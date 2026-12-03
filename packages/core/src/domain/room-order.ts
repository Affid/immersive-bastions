/**
 * What a room runs, as dnd5e saved it on the facility after the order
 * was issued. The GM's client reads it to price the order and to tell
 * later whether the room still runs what was recorded.
 */

/** A trade waiting for the order to complete (dnd5e's `trade.pending`). */
export interface TradeState {
  readonly operation: "buy" | "sell" | null;
  /** Goods bought or sold, or a livestock deal's price; null for none. */
  readonly value: number | null;
  /** Livestock bought, or sold, in this deal. */
  readonly creatures: readonly string[];
  /** "Fully Stock": stock the room instead of buying goods. */
  readonly stocked: boolean;
}

export interface RoomOrder {
  /** dnd5e's `progress.order`; empty when the room is idle. */
  readonly order: string;
  /** dnd5e's `progress.max`; 0 when the order has none. */
  readonly days: number;
  readonly craftItem: string | null;
  readonly quantity: number;
  /** The size chosen for a build. */
  readonly buildingSize: string | null;
  /** The facility's size now. */
  readonly size: string;
  /** Special facilities grow at once when enlarged. */
  readonly special: boolean;
  readonly trade: TradeState | null;
  /** The Gaming Hall: its trade buys and sells nothing (docs/PLAN.md 8.6). */
  readonly freeTrade?: boolean;
  /** A Theater, whose Empower is 14 days of rehearsal (M6 part 3). */
  readonly rehearsal?: boolean;
  /** The Artificer's Forge: its two hirelings halve a craft's days (8.13). */
  readonly halfDays?: boolean;
  /** A book room's own order at the book's gold and days (8.13). */
  readonly book?: { readonly gold: number; readonly days: number };
}

/** Orders whose craft item and quantity are what they make. */
export const MAKES_ITEMS: ReadonlySet<string> = new Set(["craft", "harvest"]);

/** Whether the room has an order with days still to run. */
export function isRunning(room: RoomOrder): boolean {
  return room.order !== "" && room.days > 0;
}

/** Two trades are the same deal, whatever order the creatures are in. */
export function sameTrade(a: TradeState | null, b: TradeState | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.operation !== b.operation || a.value !== b.value) return false;
  if (a.stocked !== b.stocked || a.creatures.length !== b.creatures.length)
    return false;
  const sorted = (list: readonly string[]): string[] => [...list].sort();
  const left = sorted(a.creatures);
  return sorted(b.creatures).every((uuid, i) => uuid === left[i]);
}
