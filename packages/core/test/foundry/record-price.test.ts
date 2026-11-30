import { describe, expect, it, vi } from "vitest";
import type { RoomOrder } from "../../src/domain/room-order.ts";
import {
  capsRefuse,
  correctRoom,
  loadCraftItem,
  recruitPrice,
  rolledDays,
  typedCosts,
  type PriceDeps,
  type Priced,
} from "../../src/foundry/record-price.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type {
  ChatMessageDocument,
  FacilityItem,
} from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

function room(changes: Partial<RoomOrder> = {}): RoomOrder {
  return {
    order: "recruit",
    days: 7,
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    special: true,
    trade: null,
    ...changes,
  };
}

function setup(subtype: string, settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { facility } = characterWithFacility(world, subtype);
  const deps: PriceDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    lookups: {
      craftCost: () => Promise.resolve(undefined),
      livestockWorth: () => Promise.resolve(0),
      facilitySizes: () => [],
      orderDays: () => undefined,
    },
    categoryOf: () => "armaments",
  };
  return { world, facility, real: facility as unknown as FacilityItem, deps };
}

describe("recruitPrice", () => {
  it("has nothing to price for other orders or a Barrack", async () => {
    const { real, world } = setup("barrack");
    await expect(
      recruitPrice(real, room({ order: "craft" }), world.port),
    ).resolves.toEqual({ choice: null });
    await expect(recruitPrice(real, room(), world.port)).resolves.toEqual({
      choice: null,
    });
  });

  it("takes a War Room's lieutenant or soldiers, free", async () => {
    const { facility, real, world } = setup("warRoom");
    await facility.setFlag(M, "recruit", {
      kind: "soldiers",
      count: 4,
      mounted: true,
    });
    await expect(recruitPrice(real, room(), world.port)).resolves.toEqual({
      choice: { kind: "soldiers", count: 4, mounted: true },
    });
  });

  it("refuses a War Room asked for a guild assignment", async () => {
    const { facility, real, world } = setup("warRoom");
    await facility.setFlag(M, "recruit", { kind: "guild", guild: "bakers" });
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
  });

  it("refuses a War Room asked for a creature, or nothing", async () => {
    const { facility, real, world } = setup("warRoom");
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
    await facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: "Compendium.a.b.Actor.c",
      name: "x",
      size: "med",
      cr: 1,
    });
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
  });

  it("refuses a Menagerie creature whose source is gone or no NPC", async () => {
    const { facility, real, world } = setup("menagerie");
    const uuid = "Compendium.a.b.Actor.c";
    await facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: uuid,
      name: "x",
      size: "med",
      cr: 1,
    });
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
    world.documents.set(uuid, {
      type: "character",
      system: { traits: { size: "med" }, details: { cr: 1 } },
    });
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
  });
});

describe("recruitPrice for a Guildhall", () => {
  it("takes the guild from the facility's guild flag, free", async () => {
    const { facility, real, world } = setup("guildhall");
    await facility.setFlag(M, "guild", "brewers");
    await facility.setFlag(M, "recruit", { kind: "guild", guild: "thieves" });
    await expect(recruitPrice(real, room(), world.port)).resolves.toEqual({
      choice: { kind: "guild", guild: "brewers" },
    });
  });

  it("refuses without a guild it can read", async () => {
    const { facility, real, world } = setup("guildhall");
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
    await facility.setFlag(M, "guild", "pirates");
    await expect(
      recruitPrice(real, room(), world.port),
    ).resolves.toBeUndefined();
  });
});

describe("rolledDays", () => {
  const priced: Priced = {
    costGp: 0,
    days: 7,
    corrections: {},
    unpriced: false,
  };

  it.each(["adventurers", "thieves"] as const)(
    "rolls the %s guild's days once and sets them exactly",
    async (guild) => {
      // Arrange
      const { world } = setup("guildhall");
      const roll = vi.spyOn(world.port, "roll");
      world.rolls.push([3]);

      // Act
      const result = await rolledDays(
        { kind: "guild", guild },
        priced,
        world.port,
      );

      // Assert
      expect(roll).toHaveBeenCalledExactlyOnceWith("1d6 + 1");
      expect(result).toEqual({ ...priced, days: 3, corrections: { days: 3 } });
    },
  );

  it("keeps the other guilds', other recruits' and other orders' days", async () => {
    const { world } = setup("guildhall");
    const roll = vi.spyOn(world.port, "roll");

    for (const choice of [
      { kind: "guild", guild: "bakers" } as const,
      { kind: "lieutenant" } as const,
      null,
    ])
      await expect(rolledDays(choice, priced, world.port)).resolves.toBe(
        priced,
      );
    expect(roll).not.toHaveBeenCalled();
  });

  it("keeps the days when the roll makes no sense", async () => {
    const { world } = setup("guildhall");
    vi.spyOn(world.port, "roll").mockResolvedValueOnce({ total: 0, dice: [] });

    await expect(
      rolledDays({ kind: "guild", guild: "thieves" }, priced, world.port),
    ).resolves.toBe(priced);
  });
});

describe("capsRefuse", () => {
  it("leaves orders that don't craft alone", () => {
    const { real, deps } = setup("smithy");
    expect(capsRefuse(real, room({ order: "harvest" }), deps)).toBe(false);
  });

  it("lets anything through when the GM switched the limits off", () => {
    const { real, deps } = setup("smithy", { enforceCaps: false });
    const craft = room({ order: "craft", craftItem: "Item.gone" });
    expect(capsRefuse(real, craft, deps)).toBe(false);
  });

  it("refuses an item it can't read", () => {
    const { real, deps } = setup("smithy");
    const craft = room({ order: "craft", craftItem: "Item.gone" });
    expect(capsRefuse(real, craft, deps)).toBe(true);
  });
});

describe("loadCraftItem", () => {
  it("loads the room's item before the checks read it", async () => {
    const world = fakeWorld();
    const fromUuid = vi.fn(() => Promise.resolve(null));
    await loadCraftItem(room({ order: "craft", craftItem: "Item.x" }), {
      ...world.port,
      fromUuid,
    });
    expect(fromUuid).toHaveBeenCalledWith("Item.x");
  });

  it("loads nothing for an order without an item", async () => {
    const world = fakeWorld();
    const fromUuid = vi.fn(() => Promise.resolve(null));
    await loadCraftItem(room(), { ...world.port, fromUuid });
    expect(fromUuid).not.toHaveBeenCalled();
  });

  it("leaves a failed load to the checks, which refuse it", async () => {
    const world = fakeWorld();
    const fromUuid = vi.fn(() => Promise.reject(new Error("bad uuid")));
    await expect(
      loadCraftItem(room({ order: "craft", craftItem: "bad" }), {
        ...world.port,
        fromUuid,
      }),
    ).resolves.toBeUndefined();
  });
});

describe("typedCosts", () => {
  it("reads the card's numbers, and nothing odd", () => {
    const card = (costs: unknown) =>
      ({ system: { costs } }) as unknown as ChatMessageDocument;
    expect(typedCosts(card({ gold: 5, days: 2 }))).toEqual({
      gold: 5,
      days: 2,
    });
    expect(typedCosts(card({ gold: -5, days: 1.5 }))).toEqual({
      gold: 0,
      days: 0,
    });
    expect(typedCosts(card(undefined))).toEqual({ gold: 0, days: 0 });
  });
});

describe("correctRoom at a Gaming Hall", () => {
  it("clears the pending deal and returns the room without it", async () => {
    // Arrange
    const { facility, real } = setup("gamingHall");
    const before = room({
      order: "trade",
      freeTrade: true,
      trade: { operation: "buy", value: null, creatures: [], stocked: true },
    });

    // Act
    const after = await correctRoom(real, before, { clearTrade: true });

    // Assert
    expect(facility.updates).toContainEqual({
      "system.trade.pending.operation": null,
      "system.trade.pending.stocked": false,
      "system.trade.pending.value": null,
      "system.trade.pending.creatures": [],
    });
    expect(after.trade).toEqual({
      operation: null,
      value: null,
      creatures: [],
      stocked: false,
    });
  });
});
