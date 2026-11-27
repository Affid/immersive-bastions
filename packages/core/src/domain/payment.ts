import { COPPER_PER_GOLD } from "./money.ts";

/**
 * When an order's cost is paid (setting). The rules never say, so the
 * table picks: when the order is issued, when it completes, or the GM
 * decides each time.
 */
export type PaymentTiming = "issue" | "completion" | "gm";

/** Orders whose results are items, which can be held until paid. */
const HOLDABLE_ORDERS: ReadonlySet<string> = new Set(["craft", "harvest"]);

export function allowsPayOnCompletion(order: string): boolean {
  return HOLDABLE_ORDERS.has(order);
}

/**
 * The timing that applies to an order: pay on completion only works for
 * orders that make items; others pay when issued.
 */
export function effectiveTiming(
  setting: PaymentTiming,
  order: string,
): PaymentTiming {
  return setting === "completion" && !allowsPayOnCompletion(order)
    ? "issue"
    : setting;
}

export type IssueDecision = "free" | "pay" | "await" | "defer";

export interface IssueContext {
  readonly costGp: number;
  readonly timing: PaymentTiming;
  /** What the payer's purses hold together. */
  readonly availableCopper: number;
}

/** What happens to an order's cost when it is issued. */
export function decideOnIssue(context: IssueContext): IssueDecision {
  const { costGp, timing, availableCopper } = context;
  if (costGp <= 0) return "free";
  if (timing === "completion") return "defer";
  if (timing === "gm") return "await";
  return availableCopper >= costGp * COPPER_PER_GOLD ? "pay" : "await";
}

/**
 * Whether the owner's own coins can pay a bastion cost. Coins carried on
 * an adventure aren't at the bastion, so while the owner is away the
 * table can have costs paid from the bastion's purse only (setting).
 * Magic that reaches the hirelings carries no coins, so it doesn't count.
 */
export function ownCoinsUsable(
  away: boolean,
  awayPaysFromPurse: boolean,
): boolean {
  return !(away && awayPaysFromPurse);
}
