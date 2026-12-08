import { MODULE_ID } from "../constants.ts";
import {
  afterOrder,
  chooseMaintain,
  closeTurn,
  lockMaintain,
  orderRefusal,
  takeBackMaintain,
  type OrderRefusal,
  type Presence,
  type TurnRecord,
} from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import type { GmStateStore } from "./gm-state.ts";
import { flag, FLAG, readPresence, readTurnRecord } from "./flags.ts";
import { escapeHtml } from "./html.ts";
import type { OrderActivity } from "./orders.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ModuleSettings } from "./settings.ts";
import { isFacility, type ActorDocument } from "./types.ts";

export interface TurnDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly onError: (error: unknown) => void;
  /** Rolls and applies the character's Bastion Events (GM's client). */
  readonly rollEvent: (character: ActorDocument) => Promise<unknown>;
  /** What only the GM decides: the turn count, events rolled, absence. */
  readonly gm: GmStateStore;
  /** Runs one bastion's turn work one step at a time. */
  readonly serial: Serializer;
  readonly isGM: () => boolean;
  readonly canManage: (character: ActorDocument) => boolean;
  /** Whether a given user may act for the character: an owner or a GM. */
  readonly canUserManage: (userId: string, character: ActorDocument) => boolean;
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
}

const T = `${MODULE_ID}.turns`;

/** Presence: the owner's flags, with out of commission from the GM's state. */
export function presenceOf(
  bastion: ActorDocument,
  deps: Pick<TurnDeps, "gm">,
): Presence {
  return {
    ...readPresence(bastion),
    outOfCommission: deps.gm.get(bastion.id).outOfCommission,
  };
}

export function turnRefusal(
  character: ActorDocument,
  deps: TurnDeps,
): OrderRefusal | undefined {
  const bastion = findBastionActor(character, deps.port);
  return bastion
    ? orderRefusal(readTurnRecord(bastion), presenceOf(bastion, deps))
    : undefined;
}

/**
 * Rolls the event of the GM's current turn once: the GM's state, which
 * players can't write, remembers the turn it was rolled for.
 */
async function rollOnce(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  const state = deps.gm.get(bastion.id);
  if (state.rolledFor === state.turn) return;
  await deps.gm.update(bastion.id, { rolledFor: state.turn });
  await deps.rollEvent(character).catch(deps.onError);
}

export type MaintainOutcome =
  | "maintained"
  | "maintained-open"
  | "orders-given"
  | "no-bastion"
  | "forbidden"
  | OrderRefusal;

/**
 * The owner issues Maintain for this turn; its event is rolled at once,
 * or at its lock while owners may change orders.
 */
export function maintain(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<MaintainOutcome> {
  if (!deps.canManage(character)) return Promise.resolve("forbidden");
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return Promise.resolve("no-bastion");
  return deps.serial(bastion.id, async () => {
    const record = readTurnRecord(bastion);
    if (record.mode === "orders") return "orders-given";
    const refusal = orderRefusal(record, presenceOf(bastion, deps));
    if (refusal && refusal !== "maintain") return refusal;
    const open = deps.settings().changeOrders;
    const chosen = chooseMaintain(record, !open);
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, chosen.record);
    // Runs on the active GM's client (a request), which rolls at once.
    if (chosen.rollEvent) await rollOnce(character, bastion, deps);
    return chosen.record.eventRolled ? "maintained" : "maintained-open";
  });
}

/** Changes the turn record when `change` gives one, in the turn's queue. */
function changeTurn(
  character: ActorDocument,
  deps: TurnDeps,
  change: (record: TurnRecord) => TurnRecord | undefined,
  then?: (bastion: ActorDocument) => Promise<void>,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return Promise.resolve(false);
  return deps.serial(bastion.id, async () => {
    const next = change(readTurnRecord(bastion));
    if (!next) return false;
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, next);
    await then?.(bastion);
    return true;
  });
}

/** "Give orders instead": an open Maintain goes (PLAN-PLAY-FIXES.md 6). */
export async function takeBackTurn(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<"taken-back" | "locked" | "forbidden"> {
  if (!deps.canManage(character)) return "forbidden";
  const open = deps.settings().changeOrders;
  const back = (r: TurnRecord) => (open ? takeBackMaintain(r) : undefined);
  return (await changeTurn(character, deps, back)) ? "taken-back" : "locked";
}

/** A GM's lock: an open Maintain locks and its event is rolled, once. */
export function lockMaintainTurn(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<boolean> {
  return changeTurn(character, deps, lockMaintain, (bastion) =>
    rollOnce(character, bastion, deps),
  );
}

/** Changes where the owner is; only a GM changes out of commission. */
export async function setPresence(
  character: ActorDocument,
  patch: Partial<Presence>,
  deps: TurnDeps,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion || !deps.canManage(character)) return false;
  // Refuse before writing anything: out of commission is the GM's alone.
  if (typeof patch.outOfCommission === "boolean" && !deps.isGM()) return false;
  for (const key of ["away", "canCommunicate"] as const)
    if (typeof patch[key] === "boolean")
      await bastion.setFlag(MODULE_ID, `${FLAG.presence}.${key}`, patch[key]);
  if (typeof patch.outOfCommission === "boolean") {
    if (!deps.isGM()) return false;
    await deps.gm.update(bastion.id, {
      outOfCommission: patch.outOfCommission,
    });
  }
  return true;
}

/** GM only: whether the bastion is completely enclosed by walls. */
export async function setWalled(
  character: ActorDocument,
  walled: boolean,
  deps: TurnDeps,
): Promise<boolean> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion || !deps.isGM()) return false;
  await deps.gm.update(bastion.id, { walled });
  return true;
}

async function warnNeglect(
  character: ActorDocument,
  bastion: ActorDocument,
  state: "warn" | "abandon",
  deps: TurnDeps,
): Promise<void> {
  if (deps.gm.get(bastion.id).abandoned) return;
  const text = deps.port.localize(`${T}.neglect.${state}`, {
    name: character.name,
  });
  await deps.port.createChatMessage({
    content: `<p>${escapeHtml(text)}</p>`,
    whisper: [...deps.recipients(character)],
    speaker: { alias: character.name },
  });
  if (state === "abandon")
    await deps.gm.update(bastion.id, { abandoned: true });
}

/**
 * At a turn boundary (active GM): Maintain and its event, neglect, reset.
 * The neglect count lives in the GM's state, so an owner can't reset it.
 */
export async function closeBastionTurn(
  character: ActorDocument,
  deps: TurnDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  await deps.serial(bastion.id, async () => {
    const settings = deps.settings();
    const gm = deps.gm.get(bastion.id);
    const closed = closeTurn(
      { ...readTurnRecord(bastion), idleTurns: gm.idleTurns },
      presenceOf(bastion, deps),
      {
        autoMaintain: settings.autoMaintain,
        rollOnAutoMaintain: settings.rollOnAutoMaintain,
        neglect: settings.neglect,
        ownerLevel: character.system.details?.level ?? 1,
      },
    );
    if (closed.neglect !== "none")
      await warnNeglect(character, bastion, closed.neglect, deps);
    if (closed.rollEvent && !deps.gm.get(bastion.id).abandoned)
      await rollOnce(character, bastion, deps);
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, closed.next);
    await deps.gm.update(bastion.id, {
      turn: deps.gm.get(bastion.id).turn + 1,
      idleTurns: closed.next.idleTurns,
      // Back in commission: the bastion is staffed again.
      ...(closed.next.idleTurns === 0 ? { abandoned: false } : {}),
    });
  });
}

function orderOwner(activity: OrderActivity): ActorDocument | undefined {
  if (activity.type !== "order") return undefined;
  const facility = activity.item.parent?.items.get(activity.item.id);
  return isFacility(facility) ? (facility.parent ?? undefined) : undefined;
}

/** On the active GM's client at startup: events asked for while away. */
export async function sweepPendingEvents(
  characters: readonly ActorDocument[],
  deps: TurnDeps,
): Promise<void> {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion || flag(bastion, FLAG.eventPending) !== true) continue;
    await bastion.unsetFlag(MODULE_ID, FLAG.eventPending);
    await deps.serial(bastion.id, () => rollOnce(character, bastion, deps));
  }
}

/**
 * Orders are refused on a Maintain turn and while the owner can't reach
 * the bastion (a courtesy on the player's client; the GM's client checks
 * what it records).
 */
export function installTurnEngine(hooks: HookBus, deps: TurnDeps): void {
  hooks.on("dnd5e.preUseActivity", (activity: OrderActivity) => {
    const character = orderOwner(activity);
    const refusal = character ? turnRefusal(character, deps) : undefined;
    if (!refusal) return undefined;
    deps.port.notify("warn", deps.port.localize(`${T}.refused.${refusal}`));
    return false;
  });
}

/**
 * An issued order makes an undecided turn an Orders turn. Called on the
 * GM's client, which records the order (players can't write the record).
 */
export async function markOrdersTurn(bastion: ActorDocument): Promise<void> {
  const record = readTurnRecord(bastion);
  if (record.mode === "undecided")
    await bastion.setFlag(MODULE_ID, FLAG.turnRecord, afterOrder(record));
}
