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
import { ensureBastionActor, findBastionActor } from "./bastion-actor.ts";
import { deliver } from "./delivery.ts";
import {
  FLAG,
  readLedger,
  readTurn,
  type PendingDelivery,
  type ProgressSnapshot,
} from "./flags.ts";
import {
  awaitsPayment,
  clearOrderRecord,
  clearPending,
  holdOf,
  orderRecordOf,
  pendingOf,
  setLocked,
  setPending,
  setPendingField,
} from "./room-store.ts";
import { wrapMethod } from "./method-wrap.ts";
import { hasOutcome } from "../domain/outcomes.ts";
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
import { roomKind } from "../domain/room-kind.ts";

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

/** A day's advance (shorter than a turn), as the turn log gets it. */
export interface DayCall {
  /** dnd5e writes the day's updates later, in one batch. */
  readonly deferred: boolean;
}

/** Days passing for a character's bastion (active GM only). */
type OnDays = (actor: ActorDocument, days: number) => Promise<void>;

export interface CompletionDeps {
  readonly port: FoundryPort;
  /** Only a GM's client completes orders. */
  readonly isGM: () => boolean;
  /** Checks a character's running orders before they move (any GM). */
  readonly audit?: (actor: ActorDocument) => Promise<void>;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Runs one character's commits one after another. */
  readonly serial: Serializer;
  /** A new bastion turn began for this character (active GM only). */
  readonly onTurn?: (actor: ActorDocument) => Promise<void>;
  /** Days passed for this character's bastion, e.g. upkeep. */
  readonly onAdvance?: OnDays;
  /** Days are about to pass: visits count them first. */
  readonly beforeAdvance?: OnDays;
  /** A recruit order finished (it has no items or gold to deliver). */
  readonly onRecruit?: (facility: FacilityItem) => Promise<void>;
  /** What a recruit needs loaded first; if it fails, the record waits. */
  readonly readyForRecruit?: (facility: FacilityItem) => Promise<void>;
  /** An order with an outcome of its own finished (docs/PLAN.md 8.6). */
  readonly onOutcome?: (facility: FacilityItem, order: string) => Promise<void>;
  /** What an outcome needs loaded first (the GM's chunk). */
  readonly readyForOutcome?: (facility: FacilityItem) => Promise<void>;
  /**
   * The turn log (docs/PLAN-REVERT.md): a turn, or a day shorter than a
   * turn (`day`, docs/PLAN.md 13), starts, and it ended.
   */
  readonly turnLog?: {
    start(actor: ActorDocument, days: number, day?: DayCall): Promise<void>;
    /** `day`: the start was a day's; the end closes only that. */
    end(actor: ActorDocument, day?: boolean): Promise<void>;
  };
  /** Results were locked until their cost is paid. */
  readonly onLocked: (
    facility: FacilityItem,
    batch: LockedBatch,
    entry: LedgerEntry,
  ) => Promise<void>;
}

/** Not results: a facility's turn without an order, or its repair. */
const NO_RESULT_ORDERS: ReadonlySet<string> = new Set(["maintain", "repair"]);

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
  bastion: ActorDocument,
): LedgerEntry | undefined {
  return openEntriesFor(readLedger(bastion), facility.id).find(
    (e) => e.status === "locked" && e.order === order,
  );
}

/** A finished order's own work: what it needs loaded, then the work. */
interface OnceWork {
  readonly ready?: ((facility: FacilityItem) => Promise<void>) | undefined;
  readonly run: () => Promise<void>;
}

/**
 * Runs a finished order's own work once (a recruit, an outcome), on the
 * active GM's client; false while the record must wait (another client,
 * or what the work needs failed to load, which is reported and tried
 * again at the next start).
 */
async function runOnce(
  facility: FacilityItem,
  bastion: ActorDocument,
  pending: PendingDelivery,
  work: OnceWork,
  deps: CompletionDeps,
): Promise<boolean> {
  if (!deps.port.isActiveGM()) return false;
  if (pending.delivered !== 0) return true;
  try {
    await work.ready?.(facility);
  } catch (error: unknown) {
    deps.onError(error);
    return false;
  }
  // Marked first, so a resumed record never runs it twice.
  await setPendingField(bastion, facility.id, pending.key, "delivered", 1);
  await work.run();
  return true;
}

function recruitWork(facility: FacilityItem, deps: CompletionDeps): OnceWork {
  return {
    ready: deps.readyForRecruit,
    run: async () => {
      await deps.onRecruit?.(facility);
    },
  };
}

/** An outcome that fails is reported; it is marked done, never run twice. */
function outcomeWork(
  facility: FacilityItem,
  order: string,
  deps: CompletionDeps,
): OnceWork {
  return {
    ready: deps.readyForOutcome,
    run: async () => {
      await deps.onOutcome?.(facility, order).catch(deps.onError);
    },
  };
}

/** The finished order's own work, if it has some. */
function workFor(
  facility: FacilityItem,
  order: string,
  deps: CompletionDeps,
): OnceWork | undefined {
  if (order === "recruit") return recruitWork(facility, deps);
  return hasOutcome(roomKind(facility), order)
    ? outcomeWork(facility, order, deps)
    : undefined;
}

/** Delivers or locks one pending record, then forgets it. */
async function commitPending(
  facility: FacilityItem,
  bastion: ActorDocument,
  pending: PendingDelivery,
  deps: CompletionDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const owed = owedOnCompletion(facility, pending.order, bastion);
  const plan = planCompletion(
    { ...pending, facilityId: facility.id },
    {
      target: deps.settings().deliveryTarget,
      ...(owed ? { owed } : {}),
    },
  );
  if (plan.kind === "deliver") {
    await deliver(plan, character, facility, deps.port, {
      from: pending.delivered,
      onItem: async (done) => {
        await setPendingField(
          bastion,
          facility.id,
          pending.key,
          "delivered",
          done,
        );
      },
    });
  } else if (plan.kind === "lock" && owed) {
    await setLocked(bastion, facility.id, plan.batch);
    await deps.onLocked(facility, plan.batch, owed);
  } else if (plan.kind === "none" && owed) {
    // Nothing was made, so there's nothing to pay for.
    const waived = transition(owed, "waived", deps.port.worldTime());
    await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${waived.id}`, waived);
  }
  // Only the active GM recruits or runs outcomes; the record waits for it.
  const work = workFor(facility, pending.order, deps);
  if (work && !(await runOnce(facility, bastion, pending, work, deps))) return;
  // The order is done: its record has nothing more to compare.
  if (orderRecordOf(bastion, facility.id)?.order === pending.order)
    await clearOrderRecord(bastion, facility.id);
  await clearPending(bastion, facility.id, pending.key);
}

/** Commits a facility's confirmed records, one character at a time. */
function commitFacility(
  facility: FacilityItem,
  bastion: ActorDocument,
  deps: CompletionDeps,
): Promise<void> {
  const owner = facility.parent?.uuid ?? facility.uuid;
  return deps.serial(owner, async () => {
    for (const pending of pendingOf(bastion, facility.id))
      if (pending.confirmed)
        await commitPending(facility, bastion, pending, deps);
  });
}

/**
 * Confirms the records whose progress reset is saved, and drops those
 * whose turn was never saved (the order will finish again later).
 */
async function confirmPending(
  facility: FacilityItem,
  bastion: ActorDocument,
): Promise<void> {
  for (const pending of pendingOf(bastion, facility.id)) {
    if (pending.confirmed) continue;
    if (resetSaved(facility, pending.before))
      await setPendingField(
        bastion,
        facility.id,
        pending.key,
        "confirmed",
        true,
      );
    else await clearPending(bastion, facility.id, pending.key);
  }
}

/** On the active GM's client at startup: finish interrupted deliveries. */
export async function resumeDeliveries(
  characters: readonly ActorDocument[],
  deps: CompletionDeps,
): Promise<void> {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion) continue;
    for (const item of character.items.filter(isFacility)) {
      const facility = item as FacilityItem;
      if (pendingOf(bastion, facility.id).length === 0) continue;
      await confirmPending(facility, bastion);
      await commitFacility(facility, bastion, deps);
    }
  }
}

/** Where a finished order's records go; only the active GM creates one. */
async function recordsBastion(
  facility: FacilityItem,
  found: ActorDocument | undefined,
  port: FoundryPort,
): Promise<ActorDocument | undefined> {
  const character = facility.parent;
  if (found || !character || !port.isActiveGM()) return found;
  return ensureBastionActor(character, port);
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

/** Saves a finished order's results on the bastion; none on failure. */
async function savePending(
  facility: FacilityItem,
  found: ActorDocument | undefined,
  record: Completion & { before: ProgressSnapshot; confirmed: boolean },
  deps: CompletionDeps,
): Promise<ActorDocument | undefined> {
  try {
    const store = await recordsBastion(facility, found, deps.port);
    if (!store) throw new Error(`No bastion actor for ${facility.uuid}`);
    await setPending(store, facility.id, {
      key: completionKey(record),
      order: record.order,
      items: record.items,
      gold: record.gold,
      completedAt: record.completedAt,
      before: record.before,
      confirmed: record.confirmed,
      delivered: 0,
    });
    return store;
  } catch (error: unknown) {
    deps.onError(error);
    return undefined;
  }
}

function wrapAdvanceTurn(
  bastion: BastionApi,
  deps: CompletionDeps,
  unconfirmed: Set<string>,
): void {
  wrapMethod(bastion, "advanceTurn", async (original, facility, options) => {
    if (!deps.isGM()) {
      deps.port.notify("warn", deps.port.localize(`${MODULE_ID}.holds.gmOnly`));
      return { updates: {} };
    }
    const character = facility.parent;
    const found = character
      ? findBastionActor(character, deps.port)
      : undefined;
    if (awaitsPayment(found, facility.id) || holdOf(found, facility.id))
      return { updates: {} };
    const before = snapshot(facility);
    const result = await original(facility, options);
    const completion = completionOf(facility, result, deps.port.worldTime());
    if (!completion) return result;
    const confirmed = options?.performUpdates !== false;
    const record = { ...completion, before, confirmed };
    const store = await savePending(facility, found, record, deps);
    if (!store) return result;
    if (confirmed) commitFacility(facility, store, deps).catch(deps.onError);
    else unconfirmed.add(facility.uuid);
    return result;
  });
}

/**
 * Hands the days on once per advance, on the active GM's client; a repeat
 * from another module isn't. A failure is reported, not thrown.
 */
async function passDays(
  actor: ActorDocument,
  options: AdvanceOptions | undefined,
  last: Map<string, LastBoundary>,
  deps: CompletionDeps,
  onDays: OnDays | undefined,
): Promise<void> {
  const { port } = deps;
  try {
    const days = advanceDays(options ?? {}, port.turnDays(), port.calendarOn());
    if (!onDays || days === 0 || !port.isActiveGM()) return;
    const worldTime = port.worldTime();
    const at = port.now();
    if (!options?.runWeek && isRepeat(last.get(actor.uuid), worldTime, at))
      return;
    last.set(actor.uuid, { worldTime, at });
    await onDays(actor, days);
  } catch (error: unknown) {
    deps.onError(error);
  }
}

/** What a start asked the turn log to open, if anything. */
type Opened = "turn" | "day" | undefined;

/**
 * Opens the turn log's snapshot for a turn's end, or a day's advance, on
 * the active GM's client, after the check before an advance.
 */
async function startLog(
  actor: ActorDocument,
  options: AdvanceOptions | undefined,
  last: Map<string, LastBoundary>,
  deps: CompletionDeps,
): Promise<Opened> {
  const { port, turnLog } = deps;
  const call = options ?? {};
  if (!turnLog || !port.isActiveGM()) return undefined;
  const days = advanceDays(call, port.turnDays(), port.calendarOn());
  const end = isTurnBoundary(call, port.turnDays());
  const repeat = () =>
    !call.runWeek &&
    isRepeat(last.get(actor.uuid), port.worldTime(), port.now());
  // A day shorter than a turn moves something, or isn't recorded.
  if (end ? repeat() : days === 0) return undefined;
  try {
    await turnLog.start(
      actor,
      days,
      end ? undefined : { deferred: call.performUpdates === false },
    );
    return end ? "turn" : "day";
  } catch (error: unknown) {
    deps.onError(error);
    return undefined;
  }
}

interface AdvanceMemory {
  readonly last: Map<string, LastBoundary>;
  readonly daysBefore: Map<string, LastBoundary>;
  readonly daysAfter: Map<string, LastBoundary>;
}

const memories: AdvanceMemory[] = [];

/**
 * After an undo (docs/PLAN-REVERT.md): the character's last advance is
 * forgotten, so playing the turn again at the same moment isn't taken
 * for a repeat, and its days are handed on again.
 */
export function forgetAdvance(characterUuid: string): void {
  for (const memory of memories)
    for (const map of [memory.last, memory.daysBefore, memory.daysAfter])
      map.delete(characterUuid);
}

/** dnd5e's advance with the days handed on and the turn counted. */
async function advanceAndCount(
  original: BastionApi["advanceAllFacilities"],
  actor: ActorDocument,
  options: AdvanceOptions | undefined,
  memory: AdvanceMemory,
  deps: CompletionDeps,
): Promise<unknown> {
  // Counted first, so a visit that begins in this advance keeps its days.
  await passDays(actor, options, memory.daysBefore, deps, deps.beforeAdvance);
  const result = await original(actor, options);
  await passDays(actor, options, memory.daysAfter, deps, deps.onAdvance);
  if (
    !deps.port.isActiveGM() ||
    !isTurnBoundary(options ?? {}, deps.port.turnDays())
  )
    return result;
  const worldTime = deps.port.worldTime();
  const at = deps.port.now();
  // A run's weeks follow each other within moments, at one world time.
  if (!options?.runWeek && isRepeat(memory.last.get(actor.uuid), worldTime, at))
    return result;
  memory.last.set(actor.uuid, { worldTime, at });
  await recordActorTurn(actor, deps).catch(deps.onError);
  return result;
}

function wrapAdvanceAll(bastion: BastionApi, deps: CompletionDeps): void {
  const memory: AdvanceMemory = {
    last: new Map(),
    daysBefore: new Map(),
    daysAfter: new Map(),
  };
  memories.push(memory);
  wrapMethod(
    bastion,
    "advanceAllFacilities",
    async (original, actor, options) => {
      // Before any room moves, on any GM's advance: a room the check
      // holds makes no progress.
      if (deps.isGM()) await deps.audit?.(actor).catch(deps.onError);
      const opened = await startLog(actor, options, memory.last, deps);
      try {
        return await advanceAndCount(original, actor, options, memory, deps);
      } finally {
        // Not awaited: dnd5e's next character needn't wait for it.
        if (opened)
          deps.turnLog?.end(actor, opened === "day").catch(deps.onError);
      }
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
      const store = facility.parent
        ? findBastionActor(facility.parent, deps.port)
        : undefined;
      if (!store) return;
      confirmPending(facility, store)
        .then(() => commitFacility(facility, store, deps))
        .catch(deps.onError);
    },
  );

  hooks.on("preCreateChatMessage", (message: ChatMessageDocument) => {
    if (message.type === "bastionTurn" && takesResults(deps.settings()))
      markResultsClaimed(message);
  });
}
