/**
 * The setting books' numbers the entry needs (docs/PLAN.md 8.13): orders
 * whose gold or days aren't dnd5e's, and hirelings or defenders' places
 * an item lacks or undercounts. By room kind (`room-kind.ts`).
 */

interface BookOrder {
  readonly order: string;
  readonly gold: number;
  readonly days: number;
}

const ORDERS: Readonly<Record<string, BookOrder>> = {
  // 7 days for word to spread, 7 for the tournament; 2,000 GP of prizes.
  "order-of-the-gauntlet-tournament-field": {
    order: "empower",
    gold: 2000,
    days: 14,
  },
  // 7 days for the noble to arrive, 7 staying.
  "lords-alliance-noble-residence": { order: "recruit", gold: 0, days: 14 },
};

/** By size; "" for any size. */
const HIRELINGS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  "amethyst-dragon-den": { "": 1 },
  museum: { vast: 3 },
};

/** Defenders' places, for a room made without them. */
const DEFENDERS: Readonly<Record<string, number>> = {
  "red-wizard-necropolis": 8,
};

const own = <T>(record: Readonly<Record<string, T>>, key: string) =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** The book's gold and days for this room's own order; else none. */
export function bookOrder(
  kind: string,
  order: string,
): { readonly gold: number; readonly days: number } | undefined {
  const entry = own(ORDERS, kind);
  return entry?.order === order
    ? { gold: entry.gold, days: entry.days }
    : undefined;
}

/** The book's hireling count for the room at this size; else none. */
export function bookHirelings(kind: string, size: string): number | undefined {
  const row = own(HIRELINGS, kind);
  return row ? (own(row, size) ?? own(row, "")) : undefined;
}

/** The book's defenders' places for the room; else none. */
export function bookDefenders(kind: string): number | undefined {
  return own(DEFENDERS, kind);
}
