import { MODULE_ID } from "../constants.ts";
import {
  planCompletion,
  type Completion,
  type LockedBatch,
} from "../domain/completion.ts";
import { openEntriesFor, type LedgerEntry } from "../domain/ledger.ts";
import { recordTurn } from "../domain/turns.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deliver } from "./delivery.ts";
import { FLAG, isAwaitingPayment, readLedger, readTurn } from "./flags.ts";
import { wrapMethod } from "./method-wrap.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import type {
  ActorDocument,
  ChatMessageDocument,
  FacilityItem,
  ItemDocument,
} from "./types.ts";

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
}

export interface HookBus {
  on(hook: string, fn: (...args: never[]) => unknown): number;
}

export interface CompletionDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Results were locked until their cost is paid. */
  readonly onLocked: (
    facility: FacilityItem,
    batch: LockedBatch,
    entry: LedgerEntry,
  ) => Promise<void>;
}

/** Not results: a facility's turn without an order, or its repair. */
const NO_RESULT_ORDERS: ReadonlySet<string> = new Set(["maintain", "repair"]);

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
  port: FoundryPort,
): LedgerEntry | undefined {
  const character = facility.parent;
  const bastion = character ? findBastionActor(character, port) : undefined;
  if (!bastion) return undefined;
  return openEntriesFor(readLedger(bastion), facility.id).find(
    (e) => e.status === "locked",
  );
}

/** Delivers or locks one finished order's results. */
export async function commitCompletion(
  facility: FacilityItem,
  completion: Completion,
  deps: CompletionDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const owed = owedOnCompletion(facility, deps.port);
  const plan = planCompletion(completion, {
    target: deps.settings().deliveryTarget,
    ...(owed ? { owed } : {}),
  });
  if (plan.kind === "deliver") {
    await deliver(plan, character, facility, deps.port);
  } else if (plan.kind === "lock" && owed) {
    await facility.setFlag(MODULE_ID, FLAG.lockedBatch, plan.batch);
    await deps.onLocked(facility, plan.batch, owed);
  }
}

async function recordActorTurn(
  actor: ActorDocument,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(actor, port);
  if (!bastion) return;
  const { state, isNew } = recordTurn(readTurn(bastion), port.worldTime());
  if (isNew) await bastion.setFlag(MODULE_ID, FLAG.turn, state);
}

function markResultsClaimed(message: ChatMessageDocument): void {
  const system = message.system as {
    items?: readonly Record<string, unknown>[];
    gold?: { value?: number };
  };
  message.updateSource({
    "system.items": (system.items ?? []).map((i) => ({ ...i, claimed: true })),
    "system.gold.claimed": true,
  });
}

/**
 * Wraps dnd5e's bastion advancement. A finished order's results are
 * delivered once the facility's progress reset is saved: at once when
 * `advanceTurn` saved it itself, otherwise when the update arrives (the
 * calendar saves its updates in one batch later). A room awaiting
 * payment makes no progress.
 */
export function installCompletions(
  bastion: BastionApi,
  hooks: HookBus,
  deps: CompletionDeps,
): void {
  const pending = new Map<string, Completion>();
  const commit = (facility: FacilityItem, completion: Completion): void => {
    commitCompletion(facility, completion, deps).catch(deps.onError);
  };

  wrapMethod(bastion, "advanceTurn", async (original, facility, options) => {
    if (isAwaitingPayment(facility)) return { updates: {} };
    const result = await original(facility, options);
    const completion = completionOf(facility, result, deps.port.worldTime());
    if (!completion) return result;
    if (options?.performUpdates === false)
      pending.set(facility.uuid, completion);
    else commit(facility, completion);
    return result;
  });

  wrapMethod(
    bastion,
    "advanceAllFacilities",
    async (original, actor, options) => {
      const result = await original(actor, options);
      if (options?.turn !== false && deps.port.isActiveGM())
        await recordActorTurn(actor, deps.port).catch(deps.onError);
      return result;
    },
  );

  hooks.on(
    "updateItem",
    (item: ItemDocument, changes: { system?: { progress?: unknown } }) => {
      const completion = pending.get(item.uuid);
      if (!completion || changes.system?.progress === undefined) return;
      pending.delete(item.uuid);
      commit(item as FacilityItem, completion);
    },
  );

  hooks.on("preCreateChatMessage", (message: ChatMessageDocument) => {
    if (message.type !== "bastionTurn") return;
    if (deps.settings().deliveryTarget === "chat") return;
    markResultsClaimed(message);
  });
}
