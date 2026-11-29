import type { TradeState } from "./room-order.ts";

/**
 * The Gaming Hall's trade order (docs/PLAN.md 8.6): a week of gambling,
 * then a d100 decides how many d6 the house wins, times ten in gold.
 * Numbers only; the table's text stays in the DMG module.
 */
export const GAMING_HALL = "gamingHall";

/** Each band's highest d100 roll and its number of d6. */
const BANDS: readonly { readonly upTo: number; readonly dice: number }[] = [
  { upTo: 50, dice: 1 },
  { upTo: 85, dice: 2 },
  { upTo: 95, dice: 4 },
  { upTo: 100, dice: 10 },
];

/** The d6s are multiplied by this for the gold won. */
export const WINNINGS_TIMES = 10;

/** How many d6 the d100 roll wins; a roll off the table counts as its edge. */
export function winningsDice(d100: number): number {
  const roll = Number.isFinite(d100) ? d100 : 1;
  return (BANDS.find((band) => roll <= band.upTo) ?? { dice: 10 }).dice;
}

/** The dice formula for the gold the roll wins. */
export function winningsFormula(d100: number): string {
  return `${String(winningsDice(d100))}d6 * ${String(WINNINGS_TIMES)}`;
}

/** What the order record keeps of a trade, for the winnings' check. */
export interface TradeRecord {
  readonly order: string;
  readonly costGp: number;
  readonly trade: TradeState | null;
}

/**
 * Whether the GM's client recorded the order as a Gaming Hall's free
 * trade: no gold, no deal. A costly trade whose room became a Gaming Hall
 * before it finished wins nothing.
 */
export function isFreeTrade(record: TradeRecord | undefined): boolean {
  if (record?.order !== "trade" || record.costGp !== 0) return false;
  const { trade } = record;
  return (
    trade === null ||
    (trade.operation === null &&
      !trade.stocked &&
      trade.value === null &&
      trade.creatures.length === 0)
  );
}
