import { MODULE_ID } from "../constants.ts";
import {
  completionKey,
  planCompletion,
  type Completion,
  type LockedBatch,
} from "../domain/completion.ts";
import {
  openEntriesFor,
  transition,
  type LedgerEntry,
} from "../domain/ledger.ts";
import {
  advanceDays,
  isRepeat,
  isTurnBoundary,
  nextTurn,
  type LastBoundary,
} from "../domain/turns.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deliver } from "./delivery.ts";
import {
  FLAG,
  isAwaitingPayment,
  readLedger,
  readPendingDeliveries,
  readTurn,
  type PendingDelivery,
  type ProgressSnapshot,
} from "./flags.ts";
import { wrapMethod } from "./method-wrap.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ModuleSettings } from "./settings.ts";
import type {
  ActorDocument,
  ChatMessageDocument,
  FacilityItem,
  ItemDocument,
} from "./types.ts";
import { isFacility } from "./types.ts";

export interface TurnResult {
  readonly order?: string;
  readonly items?: readonly {
    readonly uuid: string | null;
    readonly quantity: number;
  }[];
  readonly gold?: number;
  readonly updates?: object;
}

export interface AdvanceOptions {
  readonly duration?: number;
  readonly performUpdates?: boolean;
  readonly turn?: boolean;
  /** dnd5e's turn card: false leaves it out. */
  readonly summary?: boolean | "auto";
  /** The module's own: a week of a run, never a repeat of the last turn. */
  readonly runWeek?: boolean;
}

/** The parts of dnd5e's `dnd5e.bastion` the module wraps. */
export interface BastionApi {
  advanceTurn(
    facility: FacilityItem,
    options?: AdvanceOptions,
  ): Promise<TurnResult>;
  advanceAllFacilities(
    actor: ActorDocument,
    options?: AdvanceOptions,
  ): Promise<unknown>;
  /** dnd5e's turn button: asks the GM, then advances every bastion. */
  confirmAdvance?(): Promise<boolean>;
}

export interface HookBus {
  on(hook: string, fn: (...args: never[]) => unknown): number;
}

export interface CompletionDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Runs one character's commits one after another. */
  readonly serial: Serializer;
  /** A new bastion turn began for this character (active GM only). */
  readonly onTurn?: (actor: ActorDocument) => Promise<void>;
  /** Days passed for this character's bastion (active GM only), e.g. upkeep. */
  readonly onAdvance?: (actor: ActorDocument, days: number) => Promise<void>;
  /** A recruit order finished (it has no items or gold to deliver). */
  readonly onRecruit?: (facility: FacilityItem) => Promise<void>;
  /** Results were locked until their cost is paid. */
  readonly onLocked: (
    facility: FacilityItem,
    batch: LockedBatch,
    entry: LedgerEntry,
  ) => Promise<void>;
}

/** Not results: a facility's turn without an order, or its repair. */
const NO_RESULT_ORDERS: ReadonlySet<string> = new Set(["maintain", "repair"]);

const PENDING = FLAG.pendingDeliveries;

function snapshot(facility: FacilityItem): ProgressSnapshot {
  const { value, max, order } = facility.system.progress;
  return { value, max, order };
}

/** Whether the facility's progress moved on from before the turn. */
function resetSaved(facility: FacilityItem, before: ProgressSnapshot): boolean {
  const now = snapshot(facility);
  return (
    now.value !== before.value ||
    now.max !== before.max ||
    now.order !== before.order
  );
}

function completionOf(
  facility: FacilityItem,
  result: TurnResult,
  completedAt: number,
): Completion | undefined {
  if (!result.order || NO_RESULT_ORDERS.has(result.order)) return undefined;
  const items = (result.items ?? []).flatMap((i) =>
    i.uuid ? [{ uuid: i.uuid, quantity: i.quantity }] : [],
  );
  return {
    facilityId: facility.id,
    order: result.order,
    items,
    gold: result.gold ?? 0,
    completedAt,
  };
}

function owedOnCompletion(
  facility: FacilityItem,
  order: string,
  port: FoundryPort,
): { entry: LedgerEntry; bastion: ActorDocument } | undefined {
  const character = facility.parent;
  const bastion = character ? findBastionActor(character, port) : undefined;
  const entry = bastion
    ? openEntriesFor(readLedger(bastion), facility.id).find(
        (e) => e.status === "locked" && e.order === order,
      )
    : undefined;
  return bastion && entry ? { entry, bastion } : undefined;
}

/** Delivers or locks one pending record, then forgets it. */
async function commitPending(
  facility: FacilityItem,
  pending: PendingDelivery,
  deps: CompletionDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const owed = owedOnCompletion(facility, pending.order, deps.port);
  const plan = planCompletion(
    { ...pending, facilityId: facility.id },
    {
      target: deps.settings().deliveryTarget,
      ...(owed ? { owed: owed.entry } : {}),
    },
  );
  if (plan.kind === "deliver") {
    await deliver(plan, character, facility, deps.port, {
      from: pending.delivered,
      onItem: async (done) => {
        await facility.setFlag(
          MODULE_ID,
          `${PENDING}.${pending.key}.delivered`,
          done,
        );
      },
    });
  } else if (plan.kind === "lock" && owed) {
    await facility.setFlag(MODULE_ID, FLAG.lockedBatch, plan.batch);
    await deps.onLocked(facility, plan.batch, owed.entry);
  } else if (plan.kind === "none" && owed) {
    // Nothing was made, so there's nothing to pay for.
    const waived = transition(owed.entry, "waived", deps.port.worldTime());
    await owed.bastion.setFlag(
      MODULE_ID,
      `${FLAG.ledger}.${waived.id}`,
      waived,
    );
  }
  if (pending.order === "recruit") {
    // Only the active GM creates staff; the record waits for it otherwise.
    if (!deps.port.isActiveGM()) return;
    if (pending.delivered === 0) {
      // Marked first, so a resumed record never recruits twice.
      await facility.setFlag(
        MODULE_ID,
        `${PENDING}.${pending.key}.delivered`,
        1,
      );
      await deps.onRecruit?.(facility);
    }
  }
  await facility.unsetFlag(MODULE_ID, `${PENDING}.${pending.key}`);
}

/** Commits a facility's confirmed records, one character at a time. */
function commitFacility(
  facility: FacilityItem,
  deps: CompletionDeps,
): Promise<void> {
  const owner = facility.parent?.uuid ?? facility.uuid;
  return deps.serial(owner, async () => {
    for (const pending of readPendingDeliveries(facility))
      if (pending.confirmed) await commitPending(facility, pending, deps);
  });
}

/**
 * Confirms the records whose progress reset is saved, and drops those
 * whose turn was never saved (the order will finish again later).
 */
async function confirmPending(facility: FacilityItem): Promise<void> {
  for (const pending of readPendingDeliveries(facility)) {
    if (pending.confirmed) continue;
    if (resetSaved(facility, pending.before))
      await facility.setFlag(
        MODULE_ID,
        `${PENDING}.${pending.key}.confirmed`,
        true,
      );
    else await facility.unsetFlag(MODULE_ID, `${PENDING}.${pending.key}`);
  }
}

/** On the active GM's client at startup: finish interrupted deliveries. */
export async function resumeDeliveries(
  characters: readonly ActorDocument[],
  deps: CompletionDeps,
): Promise<void> {
  for (const character of characters)
    for (const item of character.items.filter(isFacility)) {
      const facility = item as FacilityItem;
      if (readPendingDeliveries(facility).length === 0) continue;
      await confirmPending(facility);
      await commitFacility(facility, deps);
    }
}

async function recordActorTurn(
  actor: ActorDocument,
  deps: CompletionDeps,
): Promise<void> {
  const bastion = findBastionActor(actor, deps.port);
  if (!bastion) return;
  await bastion.setFlag(
    MODULE_ID,
    FLAG.turn,
    nextTurn(readTurn(bastion), deps.port.worldTime()),
  );
  await deps.onTurn?.(actor);
}

function markResultsClaimed(message: ChatMessageDocument): void {
  const items = (message.system as { items?: unknown }).items;
  message.updateSource({
    "system.items": (Array.isArray(items) ? items : []).map((i: unknown) => ({
      ...(i as object),
      claimed: true,
    })),
    "system.gold.claimed": true,
  });
}

/** The module takes the results, so dnd5e's card mustn't offer them too. */
function takesResults(settings: ModuleSettings): boolean {
  return (
    settings.deliveryTarget !== "chat" ||
    settings.paymentTiming === "completion"
  );
}

function wrapAdvanceTurn(
  bastion: BastionApi,
  deps: CompletionDeps,
  unconfirmed: Set<string>,
): void {
  wrapMethod(bastion, "advanceTurn", async (original, facility, options) => {
    if (isAwaitingPayment(facility)) return { updates: {} };
    const before = snapshot(facility);
    const result = await original(facility, options);
    const completion = completionOf(facility, result, deps.port.worldTime());
    if (!completion) return result;
    const confirmed = options?.performUpdates !== false;
    const record = { ...completion, before, confirmed, delivered: 0 };
    try {
      await facility.setFlag(
        MODULE_ID,
        `${PENDING}.${completionKey(completion)}`,
        record,
      );
    } catch (error: unknown) {
      deps.onError(error);
      return result;
    }
    if (confirmed) commitFacility(facility, deps).catch(deps.onError);
    else unconfirmed.add(facility.uuid);
    return result;
  });
}

/** Hands the days on once per advance; a repeat from another module isn't. */
async function passDays(
  actor: ActorDocument,
  options: AdvanceOptions | undefined,
  last: Map<string, LastBoundary>,
  deps: CompletionDeps,
): Promise<void> {
  const { port } = deps;
  const days = advanceDays(options ?? {}, port.turnDays(), port.calendarOn());
  if (!deps.onAdvance || days === 0) return;
  const worldTime = port.worldTime();
  const at = port.now();
  if (!options?.runWeek && isRepeat(last.get(actor.uuid), worldTime, at))
    return;
  last.set(actor.uuid, { worldTime, at });
  await deps.onAdvance(actor, days);
}

function wrapAdvanceAll(bastion: BastionApi, deps: CompletionDeps): void {
  const last = new Map<string, LastBoundary>();
  const lastDays = new Map<string, LastBoundary>();
  wrapMethod(
    bastion,
    "advanceAllFacilities",
    async (original, actor, options) => {
      const result = await original(actor, options);
      if (deps.port.isActiveGM())
        await passDays(actor, options, lastDays, deps).catch(deps.onError);
      if (
        !deps.port.isActiveGM() ||
        !isTurnBoundary(options ?? {}, deps.port.turnDays())
      )
        return result;
      const worldTime = deps.port.worldTime();
      const at = deps.port.now();
      // A run's weeks follow each other within moments, at one world time.
      if (!options?.runWeek && isRepeat(last.get(actor.uuid), worldTime, at))
        return result;
      last.set(actor.uuid, { worldTime, at });
      await recordActorTurn(actor, deps).catch(deps.onError);
      return result;
    },
  );
}

/**
 * Wraps dnd5e's bastion advancement. A finished order's results are
 * saved on the facility first, then delivered once its progress reset is
 * saved: at once when `advanceTurn` saved it itself, otherwise when the
 * update arrives (the calendar saves in one batch later). A room
 * awaiting payment makes no progress.
 */
export function installCompletions(
  bastion: BastionApi,
  hooks: HookBus,
  deps: CompletionDeps,
): void {
  const unconfirmed = new Set<string>();
  wrapAdvanceTurn(bastion, deps, unconfirmed);
  wrapAdvanceAll(bastion, deps);

  hooks.on(
    "updateItem",
    (item: ItemDocument, changes: { system?: { progress?: unknown } }) => {
      if (!unconfirmed.has(item.uuid) || changes.system?.progress === undefined)
        return;
      unconfirmed.delete(item.uuid);
      const facility = item as FacilityItem;
      confirmPending(facility)
        .then(() => commitFacility(facility, deps))
        .catch(deps.onError);
    },
  );

  hooks.on("preCreateChatMessage", (message: ChatMessageDocument) => {
    if (message.type === "bastionTurn" && takesResults(deps.settings()))
      markResultsClaimed(message);
  });
}
