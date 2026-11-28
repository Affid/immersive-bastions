import type { Cost, FacilitySize } from "../domain/order-cost.ts";
import type { CostLookups } from "./order-facts.ts";
import type { FoundryPort } from "./port.ts";

/** dnd5e's facility config, as the cost rules read it. */
interface FacilityConfig {
  readonly sizes?: Readonly<
    Record<string, { readonly days?: unknown; readonly value?: unknown }>
  >;
  readonly orders?: Readonly<Record<string, { readonly duration?: unknown }>>;
}

interface CraftItem {
  readonly system?: {
    /** dnd5e's method; called with the system as `this`. */
    readonly getCraftCost?: (options: { baseItem: "buy" | "craft" }) => unknown;
  };
}

interface PricedActor {
  readonly system?: {
    readonly attributes?: { readonly price?: { readonly valueInGP?: unknown } };
  };
}

const whole = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;

function facilityConfig(): FacilityConfig {
  const config = (
    globalThis as unknown as {
      CONFIG?: { DND5E?: { facilities?: FacilityConfig } };
    }
  ).CONFIG;
  return config?.DND5E?.facilities ?? {};
}

/** Reads a craft cost the way dnd5e's order dialog does. */
export async function readCraftCost(
  item: CraftItem | null | undefined,
  buyBaseItem: boolean,
): Promise<Cost | undefined> {
  const system = item?.system;
  const getCraftCost = system?.getCraftCost;
  if (!system || typeof getCraftCost !== "function") return undefined;
  const cost = (await getCraftCost.call(system, {
    baseItem: buyBaseItem ? "buy" : "craft",
  })) as { days?: unknown; gold?: unknown } | null;
  const gold = whole(cost?.gold);
  const days = whole(cost?.days);
  return gold === undefined || days === undefined
    ? undefined
    : { gold: Math.floor(gold), days: Math.floor(days) };
}

/** dnd5e's livestock price: each creature's worth in gp, added, rounded down. */
export function livestockPrice(
  creatures: readonly (PricedActor | null | undefined)[],
): number {
  const total = creatures.reduce(
    (sum, c) => sum + (whole(c?.system?.attributes?.price?.valueInGP) ?? 0),
    0,
  );
  return Math.floor(total);
}

export function liveCostLookups(port: FoundryPort): CostLookups {
  return {
    craftCost: async (uuid, buyBaseItem) =>
      readCraftCost(
        (await port.fromUuid(uuid)) as CraftItem | null,
        buyBaseItem,
      ),
    livestockWorth: async (uuids) =>
      livestockPrice(
        (await Promise.all(
          uuids.map((u) => port.fromUuid(u)),
        )) as (PricedActor | null)[],
      ),
    facilitySizes: (): readonly FacilitySize[] =>
      Object.entries(facilityConfig().sizes ?? {}).flatMap(([key, size]) => {
        const days = whole(size.days);
        const gold = whole(size.value);
        return days === undefined || gold === undefined
          ? []
          : [{ key, days, gold }];
      }),
    orderDays: (order) => whole(facilityConfig().orders?.[order]?.duration),
  };
}
