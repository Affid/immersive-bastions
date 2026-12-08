/**
 * The Storehouse's limits by its owner's level (docs/PLAN-PLAY-FIXES.md
 * 4): the most its goods may be worth, in gold, and its sales' premium, in
 * percent. dnd5e keeps one number of each and never changes it; the module
 * raises them as the character levels, and never lowers a higher one, so
 * a GM's own number stands.
 */

export const STOREHOUSE = "storehouse";

/** A table by level: from the first level on, the number after it. */
type ByLevel = readonly (readonly [level: number, value: number])[];

/** The goods' limit in gold, highest level first. */
const STOCK_LIMITS: ByLevel = [
  [13, 5000],
  [9, 2000],
  [5, 500],
];

/** The sales' premium in percent, highest level first. */
const PROFITS: ByLevel = [
  [17, 100],
  [13, 50],
  [9, 20],
  [5, 10],
];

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

/** The level's numbers; none below level 5 or at a level not read. */
export function storehouseLimits(
  level: number,
): { readonly stockMax: number; readonly profit: number } | undefined {
  const stockMax = atLevel(STOCK_LIMITS, level);
  const profit = atLevel(PROFITS, level);
  return stockMax === undefined || profit === undefined
    ? undefined
    : { stockMax, profit };
}

/** The numbers to write: the level's, only where the facility's are lower. */
export function storehouseRaise(
  current: StorehouseNumbers,
  level: number,
): StorehouseRaise {
  const limits = storehouseLimits(level);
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
