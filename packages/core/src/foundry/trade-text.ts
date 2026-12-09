import { MODULE_ID } from "../constants.ts";
import type { FacilitySystem } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * A facility's trade in words (docs/PLAN-PLAY-FIXES.md 4), for its card on
 * the Facilities tab and its tile on dnd5e's Bastion tab, as dnd5e's own
 * facility list showed it: the goods' worth of their limit and the sale's
 * premium, the livestock of their places, a stock bought whole, and what
 * a running Trade order buys or sells. Read in the entry, so the sheet's
 * chunk and the Bastion window share it.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

type Trade = NonNullable<FacilitySystem["trade"]>;

const T = `${MODULE_ID}.trade`;

const amount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

/** The goods' worth of their limit; the Storage tab shows it too. */
export function goodsLine(trade: Trade, l: Localize): string | undefined {
  const max = amount(trade.stock?.max);
  if (max <= 0)
    return trade.stock?.stocked === true
      ? l("DND5E.FACILITY.Trade.Stocked.Supplement")
      : undefined;
  const data = {
    value: goldText(amount(trade.stock?.value)),
    max: goldText(max),
  };
  const profit = amount(trade.profit);
  return profit > 0
    ? l(`${T}.goodsProfit`, { ...data, profit: String(profit) })
    : l(`${T}.goods`, data);
}

function creaturesLine(trade: Trade, l: Localize): string | undefined {
  const max = amount(trade.creatures?.max);
  if (max <= 0) return undefined;
  const count = trade.creatures?.value?.length ?? 0;
  return l(`${T}.creatures`, { count: String(count), max: String(max) });
}

/** What a running Trade order buys or sells; nothing without one. */
function dealLine(system: FacilitySystem, l: Localize): string | undefined {
  const pending = system.trade?.pending;
  const { order, max } = system.progress;
  if (order !== "trade" || amount(max) <= 0 || !pending) return undefined;
  const { operation } = pending;
  if (operation !== "buy" && operation !== "sell") return undefined;
  const buying = operation === "buy";
  const value = goldText(amount(pending.value));
  const count = pending.creatures?.length ?? 0;
  if (count > 0)
    return l(`${T}.${buying ? "buyingCreatures" : "sellingCreatures"}`, {
      count: String(count),
      value,
    });
  if (typeof pending.value === "number")
    return l(`${T}.${buying ? "buying" : "selling"}`, { value });
  return buying && pending.stocked === true ? l(`${T}.buyingStock`) : undefined;
}

/** The facility's trade, a line each; none for a facility without. */
export function tradeLines(
  system: FacilitySystem,
  l: Localize,
): readonly string[] {
  const { trade } = system;
  if (!trade) return [];
  return [
    goodsLine(trade, l),
    creaturesLine(trade, l),
    dealLine(system, l),
  ].filter((line): line is string => line !== undefined);
}
