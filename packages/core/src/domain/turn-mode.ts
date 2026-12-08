/**
 * Each bastion turn is an Orders turn or a Maintain turn (2024 DMG):
 * Maintain is one order for the whole bastion, it bars other orders that
 * turn, and the DM rolls once on the Bastion Events table right away. An
 * absent owner counts as Maintain unless they can reach the hirelings by
 * magic. Any Maintain counts as an order for neglect (docs/PLAN.md, 5.1).
 */
export type TurnMode = "undecided" | "orders" | "maintain";

export interface Presence {
  readonly away: boolean;
  /** Can reach the hirelings with Sending or similar magic. */
  readonly canCommunicate: boolean;
  /** Dead, captured, lost: marked by the GM. */
  readonly outOfCommission: boolean;
}

export const PRESENT: Presence = Object.freeze({
  away: false,
  canCommunicate: false,
  outOfCommission: false,
});

export interface TurnRecord {
  readonly mode: TurnMode;
  readonly eventRolled: boolean;
  /** Consecutive turns without any order, for neglect. */
  readonly idleTurns: number;
}

export const NEW_TURN: TurnRecord = Object.freeze({
  mode: "undecided",
  eventRolled: false,
  idleTurns: 0,
});

export type OrderRefusal = "maintain" | "away" | "out-of-commission";

const cutOff = (p: Presence): boolean => p.away && !p.canCommunicate;

/** Why an owner can't direct their hirelings now, if they can't. */
export function absentRefusal(
  presence: Presence,
): Exclude<OrderRefusal, "maintain"> | undefined {
  if (presence.outOfCommission) return "out-of-commission";
  if (cutOff(presence)) return "away";
  return undefined;
}

export function orderRefusal(
  record: TurnRecord,
  presence: Presence,
): OrderRefusal | undefined {
  const absent = absentRefusal(presence);
  if (absent) return absent;
  if (record.mode === "maintain") return "maintain";
  return undefined;
}

export function afterOrder(record: TurnRecord): TurnRecord {
  return Object.freeze({ ...record, mode: "orders" });
}

/**
 * The owner issues Maintain: the event is rolled at once, once; or, while
 * owners may change orders, when Maintain locks (`lockMaintain`).
 */
export function chooseMaintain(
  record: TurnRecord,
  rollNow = true,
): {
  readonly record: TurnRecord;
  readonly rollEvent: boolean;
} {
  if (record.mode === "orders")
    throw new Error("Orders were already given this turn");
  return {
    record: Object.freeze({
      ...record,
      mode: "maintain",
      eventRolled: rollNow || record.eventRolled,
    }),
    rollEvent: rollNow && !record.eventRolled,
  };
}

/** Maintain chosen while orders can change: its event not rolled yet. */
export const isOpenMaintain = (record: TurnRecord): boolean =>
  record.mode === "maintain" && !record.eventRolled;

/** "Give orders instead": an open Maintain goes; none once its event rolled. */
export function takeBackMaintain(record: TurnRecord): TurnRecord | undefined {
  return isOpenMaintain(record)
    ? Object.freeze({ ...record, mode: "undecided" })
    : undefined;
}

/** An open Maintain locks, its event to be rolled; none to lock otherwise. */
export function lockMaintain(record: TurnRecord): TurnRecord | undefined {
  return isOpenMaintain(record)
    ? Object.freeze({ ...record, eventRolled: true })
    : undefined;
}

export interface CloseOptions {
  /** An undecided turn becomes Maintain when it ends. */
  readonly autoMaintain: boolean;
  /** Whether that automatic Maintain rolls an event. */
  readonly rollOnAutoMaintain: boolean;
  readonly neglect: boolean;
  readonly ownerLevel: number;
}

export type NeglectState = "none" | "warn" | "abandon";

export interface TurnClose {
  readonly next: TurnRecord;
  readonly maintained: boolean;
  readonly rollEvent: boolean;
  readonly neglect: NeglectState;
}

const NEGLECT_WARNING_TURNS = 2;

function neglectState(idle: number, options: CloseOptions): NeglectState {
  if (!options.neglect || idle === 0) return "none";
  if (idle >= options.ownerLevel) return "abandon";
  return idle >= options.ownerLevel - NEGLECT_WARNING_TURNS ? "warn" : "none";
}

/** What ending a turn means: Maintain, its event, neglect, the next turn. */
export function closeTurn(
  record: TurnRecord,
  presence: Presence,
  options: CloseOptions,
): TurnClose {
  const absent = cutOff(presence) || presence.outOfCommission;
  const automatic =
    record.mode === "undecided" && (absent || options.autoMaintain);
  const maintained = record.mode === "maintain" || automatic;
  const rollEvent =
    !record.eventRolled &&
    (record.mode === "maintain" ||
      (automatic && (absent || options.rollOnAutoMaintain)));
  const idleTurns = presence.outOfCommission ? record.idleTurns + 1 : 0;
  return {
    next: Object.freeze({ ...NEW_TURN, idleTurns }),
    maintained,
    rollEvent,
    neglect: neglectState(idleTurns, options),
  };
}
