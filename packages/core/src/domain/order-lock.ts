/**
 * Open and locked orders (docs/PLAN-PLAY-FIXES.md 6): an order is open
 * from its record until it locks, at a GM's Lock orders or at the next
 * advance over it, whichever comes first. While open its owner may cancel
 * or change it. Maintain is open until its Bastion Event is rolled.
 */
import type { Later, OrderRecord } from "./order-record.ts";
import type { TurnRecord } from "./turn-mode.ts";

type Records = Readonly<Record<string, OrderRecord>>;

const ID = /^[A-Za-z0-9]{1,64}$/;
const MAX_TURN = 1_000_000;

/**
 * A stored record's lock, card and turn (order-record.ts), each left out
 * when absent or not valid: a lock written as null is open.
 */
export function readLater(raw: unknown): Later {
  if (typeof raw !== "object" || raw === null) return {};
  const { lockedAt: at, messageId: id, turn } = raw as Record<string, unknown>;
  const whole = Number.isSafeInteger(turn) && Number(turn) >= 0;
  return {
    ...(typeof at === "number" && Number.isFinite(at) ? { lockedAt: at } : {}),
    ...(typeof id === "string" && ID.test(id) ? { messageId: id } : {}),
    ...(whole && Number(turn) <= MAX_TURN ? { turn: Number(turn) } : {}),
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

/** A Travel's event, rolled at the lock as Maintain's (PLAN-KHORVAIRE-ROOMS.md 5). */
export function lockTravel(record: TurnRecord): TurnRecord | undefined {
  return record.travel === true && !record.eventRolled
    ? Object.freeze({ ...record, eventRolled: true })
    : undefined;
}

export const isOpenOrder = (record: OrderRecord): boolean =>
  record.lockedAt === undefined;

/** The facility ids of the open records, to lock. */
export function openIds(records: Records): readonly string[] {
  return Object.keys(records).filter((id) => {
    const record = records[id];
    return record !== undefined && isOpenOrder(record);
  });
}

/** The facility ids of the locked records, to unlock. */
export function lockedIds(records: Records): readonly string[] {
  return Object.keys(records).filter((id) => {
    const record = records[id];
    return record !== undefined && !isOpenOrder(record);
  });
}

/** Maintain the owner may still take back: chosen, its event not rolled. */
export function maintainOpen(
  record: TurnRecord,
  changeOrders: boolean,
): boolean {
  return changeOrders && isOpenMaintain(record);
}

/**
 * Whether another order was given in this bastion turn, by the turn
 * count each record keeps; an older record without one counts as given
 * now, so a cancel never makes a turn undecided by mistake.
 */
export function ordersThisTurn(
  records: Records,
  exceptId: string,
  turn: number,
): boolean {
  return Object.entries(records).some(
    ([id, record]) =>
      id !== exceptId && (record.turn === undefined || record.turn === turn),
  );
}
