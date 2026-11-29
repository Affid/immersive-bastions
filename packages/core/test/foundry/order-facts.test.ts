import { describe, expect, it, vi } from "vitest";
import {
  gatherFacts,
  roomOrderOf,
  type CostLookups,
} from "../../src/foundry/order-facts.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import type { RoomOrder } from "../../src/domain/room-order.ts";

function facility(system: object): FacilityItem {
  return {
    id: "fac",
    system: {
      type: { value: "special", subtype: "smithy" },
      progress: { value: 0, max: 12, order: "craft", paid: false },
      craft: { item: "Item.sword", quantity: 1 },
      disabled: false,
      size: "roomy",
      ...system,
    },
  } as unknown as FacilityItem;
}

const SIZES = [{ key: "cramped", days: 20, gold: 500 }];

function lookups(changes: Partial<CostLookups> = {}): CostLookups {
  return {
    craftCost: vi.fn(() => Promise.resolve({ gold: 50, days: 5 })),
    livestockWorth: vi.fn(() => Promise.resolve(30)),
    facilitySizes: () => SIZES,
    orderDays: () => undefined,
    ...changes,
  };
}

describe("roomOrderOf", () => {
  it("reads what a crafting room runs", () => {
    expect(roomOrderOf(facility({}))).toEqual({
      order: "craft",
      days: 12,
      craftItem: "Item.sword",
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      special: true,
      trade: null,
    });
  });

  it("reads a build, a basic room and an idle one", () => {
    const build = roomOrderOf(
      facility({
        type: { value: "basic", subtype: "bedroom" },
        progress: { value: 0, max: null, order: "", paid: false },
        building: { built: false, size: "vast" },
      }),
    );
    expect(build).toMatchObject({
      order: "",
      days: 0,
      buildingSize: "vast",
      special: false,
    });
  });

  it("reads a pending trade, dropping what isn't a deal", () => {
    const trading = roomOrderOf(
      facility({
        progress: { value: 0, max: 7, order: "trade", paid: false },
        trade: {
          pending: {
            operation: "sell",
            value: 40,
            creatures: ["Actor.a", 3],
            stocked: false,
          },
        },
      }),
    );
    expect(trading.trade).toEqual({
      operation: "sell",
      value: 40,
      creatures: ["Actor.a"],
      stocked: false,
    });
    const odd = roomOrderOf(
      facility({ trade: { pending: { operation: "steal", value: -5 } } }),
    );
    expect(odd.trade).toEqual({
      operation: null,
      value: null,
      creatures: [],
      stocked: false,
    });
  });
});

const room = (changes: Partial<RoomOrder>): RoomOrder => ({
  order: "craft",
  days: 12,
  craftItem: "Item.sword",
  quantity: 1,
  buildingSize: null,
  size: "roomy",
  special: true,
  trade: null,
  ...changes,
});

describe("gatherFacts", () => {
  it("asks dnd5e for a craft's cost, base item as chosen", async () => {
    const craftCost = vi.fn(() => Promise.resolve({ gold: 50, days: 5 }));
    const look = lookups({ craftCost });
    const facts = await gatherFacts(room({}), { buyBaseItem: true }, look, 7);
    expect(facts).toEqual({
      turnDays: 7,
      sizes: SIZES,
      craft: { gold: 50, days: 5 },
    });
    expect(craftCost).toHaveBeenCalledWith("Item.sword", true);
  });

  it("leaves the craft cost out when the item can't be read", async () => {
    const look = lookups({ craftCost: () => Promise.resolve(undefined) });
    const facts = await gatherFacts(room({}), { buyBaseItem: false }, look, 7);
    expect(facts.craft).toBeUndefined();
  });

  it("prices the livestock of a trade", async () => {
    const livestockWorth = vi.fn(() => Promise.resolve(30));
    const look = lookups({ livestockWorth });
    const trade = {
      operation: "buy" as const,
      value: 1,
      creatures: ["Actor.a"],
      stocked: false,
    };
    const facts = await gatherFacts(
      room({ order: "trade", trade }),
      { buyBaseItem: false },
      look,
      7,
    );
    expect(facts.livestockGp).toBe(30);
    expect(livestockWorth).toHaveBeenCalledWith(["Actor.a"]);
  });

  it("adds dnd5e's own duration and a recruit's price", async () => {
    const craftCost = vi.fn(() => Promise.resolve(undefined));
    const look = lookups({
      craftCost,
      orderDays: (o) => (o === "change" ? 21 : undefined),
    });
    const facts = await gatherFacts(
      room({ order: "change" }),
      { buyBaseItem: false, recruitGp: 90 },
      look,
      7,
    );
    expect(facts).toMatchObject({ orderDays: 21, recruitGp: 90 });
    expect(craftCost).not.toHaveBeenCalled();
  });
});

describe("roomOrderOf at a Gaming Hall", () => {
  it("marks its trade as buying and selling nothing", () => {
    // Arrange
    const hall = facility({
      type: { value: "special", subtype: "gamingHall" },
      progress: { value: 0, max: 7, order: "trade", paid: false },
    });

    // Act
    const room = roomOrderOf(hall);

    // Assert
    expect(room.freeTrade).toBe(true);
    expect(roomOrderOf(facility({}))).not.toHaveProperty("freeTrade");
  });
});
