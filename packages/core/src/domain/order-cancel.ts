/**
 * Cancelling an order (docs/PLAN-PLAY-FIXES.md 6): who may, what the
 * ledger entry becomes, where the coins go back and what the facility
 * is given back. An open order has made no progress, so a full refund
 * is always right; a GM cancelling a locked one decides.
 */
import { transition, type LedgerEntry, type PaidFrom } from "./ledger.ts";
import type { Coins } from "./money.ts";
import type { OrderRecord } from "./order-record.ts";

/**
 * As money.ts's, kept here so the windows and the GM's chunk that read
 * this file don't reach money.ts, which made the bundler split the entry.
 */
export const COPPER_PER_GP = 100;

const COPPER_PER_SP = 10;

const wholeCopper = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** The coins with `copper` more, given as gold, silver and copper. */
export function creditCopper(coins: Coins, copper: number): Coins {
  if (!wholeCopper(copper)) throw new RangeError("Not a whole copper amount");
  const silver = copper % COPPER_PER_GP;
  return {
    ...coins,
    gp: coins.gp + Math.floor(copper / COPPER_PER_GP),
    sp: coins.sp + Math.floor(silver / COPPER_PER_SP),
    cp: coins.cp + (silver % COPPER_PER_SP),
  };
}

/**
 * Where a paid entry's coins go back: as the payment split them, or all
 * into the purse for an entry paid before the split was kept (or one
 * whose split is more than was paid).
 */
export function refundSplit(entry: LedgerEntry): PaidFrom {
  const total = entry.amountGp * COPPER_PER_GP;
  const mine: unknown = entry.paidFrom;
  return wholeCopper(mine) && mine <= total
    ? { character: mine, purse: total - mine }
    : { character: 0, purse: total };
}

/**
 * The entry after a cancel: a paid one refunded when `refund` says so,
 * one not paid yet cancelled; undefined when it stays as it is.
 */
export function cancelledEntry(
  entry: LedgerEntry,
  refund: boolean,
  at: number,
): LedgerEntry | undefined {
  if (entry.status === "paid")
    return refund ? transition(entry, "refunded", at) : undefined;
  if (entry.status === "awaiting" || entry.status === "locked")
    return transition(entry, "cancelled", at);
  return undefined;
}

/** The GM's "Refund the cost" starts ticked until the order makes progress. */
export function refundByDefault(progress: number): boolean {
  return progress <= 0;
}

/** What the cancel reads of the facility and the record. */
export interface CancelRoom {
  readonly order: string;
  /** A running trade: the record's, else the facility's pending one. */
  readonly trade?: {
    readonly operation: "buy" | "sell" | null;
    readonly creatures: readonly string[];
  };
  /** The livestock in the facility now. */
  readonly creatures?: readonly string[];
}

const CLEARED = Object.freeze({
  "system.progress.value": 0,
  "system.progress.max": null,
  "system.progress.order": "",
  "system.progress.paid": false,
});

const NO_DEAL = Object.freeze({
  "system.trade.pending.operation": null,
  "system.trade.pending.creatures": [],
  "system.trade.pending.value": null,
  "system.trade.pending.stocked": false,
});

/**
 * The facility's update: its progress cleared as dnd5e's completion
 * leaves a room, a craft or harvest's item cleared, a trade's deal
 * cleared, and livestock a sale took out put back.
 */
export function cancelSystemUpdate(
  room: CancelRoom,
): Readonly<Record<string, unknown>> {
  if (room.order === "craft" || room.order === "harvest")
    return { ...CLEARED, "system.craft.item": null };
  if (room.order !== "trade") return { ...CLEARED };
  const sold =
    room.trade?.operation === "sell" ? room.trade.creatures : ([] as const);
  return {
    ...CLEARED,
    ...NO_DEAL,
    ...(sold.length > 0
      ? {
          "system.trade.creatures.value": [...(room.creatures ?? []), ...sold],
        }
      : {}),
  };
}

export type CancelRefusal =
  "missing" | "gm-only" | "locked" | "away" | "out-of-commission";

export interface CancelAsk {
  readonly isGM: boolean;
  /** The setting: owners may change orders until a GM locks them. */
  readonly changeOrders: boolean;
  /** The facility runs an order. */
  readonly running: boolean;
  readonly record?: OrderRecord;
  /** Why the owner can't reach the hirelings now, if they can't. */
  readonly absent?: "away" | "out-of-commission";
  /** The order's days done: an open order has none. */
  readonly progress?: number;
}

/**
 * Why the order can't be cancelled by this caller, if it can't: only a
 * running order, never a record left behind; a GM may cancel any; the
 * owner only an open one the GM's client recorded, while the setting
 * allows it and the hirelings can be reached.
 */
export function cancelRefusal(ask: CancelAsk): CancelRefusal | undefined {
  if (!ask.running) return "missing";
  if (ask.isGM) return undefined;
  if (!ask.changeOrders) return "gm-only";
  if (ask.record?.lockedAt !== undefined || !ask.record) return "locked";
  // A record written before locks existed reads as open: progress says not.
  if ((ask.progress ?? 0) > 0) return "locked";
  return ask.absent;
}
