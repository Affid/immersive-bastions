import { KUNDARAK_VAULT } from "./khorvaire-rooms.ts";

/**
 * The Storehouse's limits by its owner's level (docs/PLAN-PLAY-FIXES.md
 * 4): the most its goods may be worth, in gold, and its sales' premium, in
 * percent. dnd5e keeps one number of each and never changes it; the module
 * raises them as the character levels, and never lowers a higher one, so
 * a GM's own number stands. The Kundarak Vault's limits work the same way,
 * with its own table (docs/PLAN-KHORVAIRE-ROOMS.md 4.5).
 */

export const STOREHOUSE = "storehouse";

/** A table by level: from the first level on, the number after it. */
type ByLevel = readonly (readonly [level: number, value: number])[];

/** A room's goods' limit in gold and sales' premium in percent. */
interface TradeTables {
  readonly stock: ByLevel;
  readonly profit: ByLevel;
}

/** The rooms whose limits follow their owner's level, by room kind. */
const TABLES: ReadonlyMap<string, TradeTables> = new Map([
  [
    STOREHOUSE,
    {
      stock: [
        [13, 5000],
        [9, 2000],
        [5, 500],
      ],
      profit: [
        [17, 100],
        [13, 50],
        [9, 20],
        [5, 10],
      ],
    },
  ],
  [
    KUNDARAK_VAULT,
    {
      stock: [
        [13, 5000],
        [9, 2000],
      ],
      profit: [
        [17, 100],
        [13, 50],
        [9, 20],
      ],
    },
  ],
]);

/** Whether a room of this kind gets its limits by level. */
export const tradeLimited = (kind: string): boolean => TABLES.has(kind);

export interface StorehouseNumbers {
  readonly stockMax: number | null;
  readonly profit: number | null;
}

/** The numbers to write, each only when it rises. */
export interface StorehouseRaise {
  readonly stockMax?: number;
  readonly profit?: number;
}

const atLevel = (table: ByLevel, level: number): number | undefined =>
  table.find(([from]) => level >= from)?.[1];

/**
 * The level's numbers for a room of this kind (a Storehouse unless
 * named); none below its first level, at a level not read, or for a
 * kind with no table.
 */
export function storehouseLimits(
  level: number,
  kind: string = STOREHOUSE,
): { readonly stockMax: number; readonly profit: number } | undefined {
  const tables = TABLES.get(kind);
  if (!tables) return undefined;
  const stockMax = atLevel(tables.stock, level);
  const profit = atLevel(tables.profit, level);
  return stockMax === undefined || profit === undefined
    ? undefined
    : { stockMax, profit };
}

/** The numbers to write: the level's, only where the facility's are lower. */
export function storehouseRaise(
  current: StorehouseNumbers,
  level: number,
  kind: string = STOREHOUSE,
): StorehouseRaise {
  const limits = storehouseLimits(level, kind);
  if (!limits) return {};
  const below = (have: number | null, want: number): boolean =>
    (have ?? 0) < want;
  return {
    ...(below(current.stockMax, limits.stockMax)
      ? { stockMax: limits.stockMax }
      : {}),
    ...(below(current.profit, limits.profit) ? { profit: limits.profit } : {}),
  };
}
