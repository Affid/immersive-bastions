import { describe, expect, it } from "vitest";
import type { RoomOrder } from "../../src/domain/room-order.ts";
import {
  capsRefuse,
  recruitPrice,
  typedCosts,
  type PriceDeps,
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
