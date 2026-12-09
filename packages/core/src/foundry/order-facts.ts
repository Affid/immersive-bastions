import type { Recipe } from "../domain/room-crafts.ts";
import { bookOrder } from "../domain/book-numbers.ts";
import { ARTIFICERS_FORGE, roomKind } from "../domain/room-kind.ts";
import { GAMING_HALL } from "../domain/gaming-hall.ts";
import type { Cost, CostFacts, FacilitySize } from "../domain/order-cost.ts";
import type { RoomOrder, TradeState } from "../domain/room-order.ts";
import { THEATER } from "../domain/rest-rooms.ts";
import type { FacilityItem } from "./types.ts";

/**
 * What the GM's client reads to price an order: the room as dnd5e saved
 * it, and dnd5e's own numbers (craft costs, sizes, livestock prices).
 */

/** dnd5e's numbers, looked up on the GM's client. */
export interface CostLookups {
  /** dnd5e's `getCraftCost` of an item; none when it can't be read. */
  craftCost(itemUuid: string, buyBaseItem: boolean): Promise<Cost | undefined>;
  /** The livestock's worth, rounded down, as dnd5e prices it. */
  livestockWorth(uuids: readonly string[]): Promise<number | undefined>;
  facilitySizes(): readonly FacilitySize[];
  /** dnd5e's duration for an order, when it has its own. */
  orderDays(order: string): number | undefined;
}

/** What the asking client chose that changes the price, not an amount. */
export interface PriceChoices {
  readonly buyBaseItem: boolean;
  /** A Menagerie creature's price, from the GM's own read of it. */
  readonly recruitGp?: number;
  /** A construct's own days, from the Construct Forge's list. */
  readonly recruitDays?: number;
  /** The room's own recipe for its craft (M6 part 4). */
  readonly recipe?: Recipe;
  /** The rules' number for its harvest (M6 part 4). */
  readonly harvestQuantity?: number;
}

const MAX_CREATURES = 20;
const OPERATIONS: ReadonlySet<unknown> = new Set(["buy", "sell"]);

const wholeOrNull = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : null;

function readTrade(facility: FacilityItem): TradeState | null {
  const pending = facility.system.trade?.pending;
  if (!pending) return null;
  const creatures: readonly unknown[] = Array.isArray(pending.creatures)
    ? pending.creatures
    : [];
  return {
    operation: OPERATIONS.has(pending.operation)
      ? (pending.operation as "buy" | "sell")
      : null,
    value: wholeOrNull(pending.value),
    creatures: creatures
      .filter((u): u is string => typeof u === "string")
      .slice(0, MAX_CREATURES),
    stocked: pending.stocked === true,
  };
}

/** What the room runs, from the facility as dnd5e saved it. */
export function roomOrderOf(facility: FacilityItem): RoomOrder {
  const { system } = facility;
  const { progress, craft } = system;
  const kind = roomKind(facility);
  const book = bookOrder(kind, progress.order);
  return {
    order: progress.order,
    days: wholeOrNull(progress.max) ?? 0,
    craftItem: craft.item,
    quantity: craft.quantity,
    buildingSize: system.building?.size ?? null,
    size: system.size ?? "",
    special: system.type.value !== "basic",
    trade: readTrade(facility),
    ...(kind === GAMING_HALL ? { freeTrade: true } : {}),
    ...(kind === THEATER ? { rehearsal: true } : {}),
    ...(kind === ARTIFICERS_FORGE ? { halfDays: true } : {}),
    ...(book ? { book } : {}),
  };
}

/** Looks up what the rules need to price the room's order. */
export async function gatherFacts(
  room: RoomOrder,
  choices: PriceChoices,
  lookups: CostLookups,
  turnDays: number,
): Promise<CostFacts> {
  const craft =
    room.order === "craft" && room.craftItem
      ? await lookups.craftCost(room.craftItem, choices.buyBaseItem)
      : undefined;
  const creatures = room.order === "trade" ? (room.trade?.creatures ?? []) : [];
  const livestockGp =
    creatures.length > 0 ? await lookups.livestockWorth(creatures) : undefined;
  const orderDays = lookups.orderDays(room.order);
  return {
    turnDays,
    sizes: lookups.facilitySizes(),
    ...(craft ? { craft } : {}),
    ...(livestockGp === undefined ? {} : { livestockGp }),
    ...(orderDays === undefined ? {} : { orderDays }),
    ...(choices.recruitGp === undefined
      ? {}
      : { recruitGp: choices.recruitGp }),
    ...(choices.recruitDays === undefined
      ? {}
      : { recruitDays: choices.recruitDays }),
    ...(choices.recipe ? { recipe: choices.recipe } : {}),
    ...(choices.harvestQuantity === undefined
      ? {}
      : { harvestQuantity: choices.harvestQuantity }),
  };
}
