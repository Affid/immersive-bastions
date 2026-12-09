/**
 * What an order costs by the rules, in gold and days. dnd5e's order
 * dialog lets anyone type both, so the GM's client works them out again
 * from dnd5e's own numbers (looked up beforehand and passed in as facts)
 * and never takes an amount a player's client sends.
 */
import type { Recipe } from "./room-crafts.ts";
import type { RoomOrder, TradeState } from "./room-order.ts";

/** A Theater's Empower: 14 days of rehearsal (M6 part 3). */
export const REHEARSAL_DAYS = 14;

/** One size in dnd5e's facility size table, in the table's order. */
export interface FacilitySize {
  readonly key: string;
  readonly days: number;
  readonly gold: number;
}

/** What the GM's client looked up for an order. */
export interface CostFacts {
  /** dnd5e's length of a bastion turn, in days. */
  readonly turnDays: number;
  readonly sizes: readonly FacilitySize[];
  /** dnd5e's own duration for this order, when it has one (change: 21). */
  readonly orderDays?: number;
  /** dnd5e's `getCraftCost` of the crafted item, base item as chosen. */
  readonly craft?: { readonly gold: number; readonly days: number };
  /** The worth of the livestock in the deal, rounded down. */
  readonly livestockGp?: number;
  /** A Menagerie creature's price by challenge rating. */
  readonly recruitGp?: number;
  /** A recruit's own days, set exactly (a Construct Forge's construct). */
  readonly recruitDays?: number;
  /** The room's own recipe for the crafted item (M6 part 4). */
  readonly recipe?: Recipe;
  /** The rules' number for the harvested item (M6 part 4). */
  readonly harvestQuantity?: number;
}

export type RuleCost =
  | {
      readonly kind: "priced";
      readonly gold: number;
      readonly days: number;
      /** The days are set exactly, lower as well as higher (recipes). */
      readonly exact?: true;
    }
  /** No rule (Fully Stock) or facts missing: the GM decides. */
  | { readonly kind: "unpriced"; readonly days: number };

export interface Cost {
  readonly gold: number;
  readonly days: number;
}

type PricedCost = Extract<RuleCost, { readonly kind: "priced" }>;

const priced = (gold: number, days: number): PricedCost => ({
  kind: "priced",
  gold: Math.max(0, Math.floor(gold)),
  days: Math.max(0, Math.floor(days)),
});

/**
 * Enlarging, by dnd5e's rule: the next size's price minus this one's;
 * days only for basic rooms. A special room has grown already when the
 * order is saved, so its cost runs from the size before.
 */
export function enlargeCost(
  sizes: readonly FacilitySize[],
  sizeNow: string,
  special: boolean,
): Cost | undefined {
  const index = sizes.findIndex((s) => s.key === sizeNow);
  if (index < 0) return undefined;
  const from = sizes[special ? index - 1 : index];
  const to = sizes[special ? index : index + 1];
  if (!from || !to) return undefined;
  return { gold: to.gold - from.gold, days: special ? 0 : to.days - from.days };
}

function tradeCost(trade: TradeState | null, facts: CostFacts): RuleCost {
  const days = facts.turnDays;
  if (trade?.operation !== "buy") return priced(0, days);
  if (trade.value === null)
    return trade.stocked ? { kind: "unpriced", days } : priced(0, days);
  if (trade.creatures.length === 0) return priced(trade.value, days);
  return facts.livestockGp === undefined
    ? { kind: "unpriced", days }
    : priced(facts.livestockGp, days);
}

function fromCost(cost: Cost | undefined, days: number): RuleCost {
  return cost ? priced(cost.gold, cost.days) : { kind: "unpriced", days };
}

/** A room's own recipe: its gold, or half the price, in its own days. */
function recipeCost(recipe: Recipe, facts: CostFacts): RuleCost {
  const gold = recipe.gold === "half-price" ? facts.craft?.gold : recipe.gold;
  if (gold === undefined) return { kind: "unpriced", days: recipe.days };
  return { ...priced(gold, recipe.days), exact: true };
}

/** Two working on it: half the days, rounded up (the DMG's helpers). */
function halved(craft: Cost): RuleCost {
  return { ...priced(craft.gold, Math.ceil(craft.days / 2)), exact: true };
}

/** The room's days once the rules apply. */
export function daysAfter(room: RoomOrder, rule: RuleCost): number {
  return rule.kind === "priced" && rule.exact
    ? rule.days
    : Math.max(room.days, rule.days);
}

/** The rules' gold and days for what the room now runs. */
export function ruleCost(room: RoomOrder, facts: CostFacts): RuleCost {
  const turn = facts.turnDays;
  if (room.book) return priced(room.book.gold, room.book.days);
  switch (room.order) {
    case "craft":
      if (facts.recipe) return recipeCost(facts.recipe, facts);
      return room.halfDays && facts.craft
        ? halved(facts.craft)
        : fromCost(facts.craft, turn);
    case "harvest":
      return priced(0, turn);
    case "build":
      return fromCost(
        facts.sizes.find((s) => s.key === room.buildingSize),
        turn,
      );
    case "enlarge":
      return fromCost(enlargeCost(facts.sizes, room.size, room.special), turn);
    case "trade":
      return room.freeTrade ? priced(0, turn) : tradeCost(room.trade, facts);
    case "empower":
      return priced(
        0,
        room.rehearsal ? REHEARSAL_DAYS : (facts.orderDays ?? turn),
      );
    default:
      return facts.recruitDays === undefined
        ? priced(facts.recruitGp ?? 0, facts.orderDays ?? turn)
        : { ...priced(facts.recruitGp ?? 0, facts.recruitDays), exact: true };
  }
}

/** What the GM's client sets on the room to bring it back to the rules. */
export interface Corrections {
  /** Days raised to the rules' days. */
  readonly days?: number;
  /** A livestock sale's price, lowered to the creatures' worth. */
  readonly salePrice?: number;
  /** A deal dnd5e saved for a trade that has none (the Gaming Hall). */
  readonly clearTrade?: boolean;
  /** A harvest's quantity, set to the rules' number. */
  readonly quantity?: number;
}

const hasDeal = (trade: TradeState | null): boolean =>
  trade !== null &&
  (trade.operation !== null ||
    trade.stocked ||
    trade.value !== null ||
    trade.creatures.length > 0);

function salePrice(room: RoomOrder, facts: CostFacts): number | undefined {
  const { trade } = room;
  if (trade?.operation !== "sell" || trade.creatures.length === 0)
    return undefined;
  // Fail closed: creatures whose worth can't be read are worth nothing.
  const worth = facts.livestockGp ?? 0;
  return (trade.value ?? 0) > worth ? worth : undefined;
}

function harvestQuantity(
  room: RoomOrder,
  facts: CostFacts,
): number | undefined {
  const wanted = facts.harvestQuantity;
  if (room.order !== "harvest" || wanted === undefined) return undefined;
  return wanted === room.quantity ? undefined : wanted;
}

export function correctionsFor(
  room: RoomOrder,
  rule: RuleCost,
  facts: CostFacts,
): Corrections {
  const price = salePrice(room, facts);
  const days = daysAfter(room, rule);
  const quantity = harvestQuantity(room, facts);
  return {
    ...(days === room.days ? {} : { days }),
    ...(quantity === undefined ? {} : { quantity }),
    ...(price === undefined ? {} : { salePrice: price }),
    ...(room.freeTrade && hasDeal(room.trade) ? { clearTrade: true } : {}),
  };
}
