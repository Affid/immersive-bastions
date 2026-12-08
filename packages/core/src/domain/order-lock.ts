/**
 * Open and locked orders (docs/PLAN-PLAY-FIXES.md 6): an order is open
 * from its record until it locks, at a GM's Lock orders or at the next
 * advance over it, whichever comes first. While open its owner may cancel
 * or change it. Maintain is open until its Bastion Event is rolled.
 */
import type { OrderRecord } from "./order-record.ts";
import type { TurnRecord } from "./turn-mode.ts";

type Records = Readonly<Record<string, OrderRecord>>;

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

const openMaintainOf = (record: TurnRecord): boolean =>
  record.mode === "maintain" && !record.eventRolled;

/** Maintain the owner may still take back: chosen, its event not rolled. */
export function maintainOpen(
  record: TurnRecord,
  changeOrders: boolean,
): boolean {
  return changeOrders && openMaintainOf(record);
}

/** "Give orders instead": an open Maintain goes; none once its event rolled. */
export function takeBackMaintain(record: TurnRecord): TurnRecord | undefined {
  return openMaintainOf(record)
    ? Object.freeze({ ...record, mode: "undecided" })
    : undefined;
}

/** An open Maintain locks, its event to be rolled; none to lock otherwise. */
export function lockMaintain(record: TurnRecord): TurnRecord | undefined {
  return openMaintainOf(record)
    ? Object.freeze({ ...record, eventRolled: true })
    : undefined;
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
