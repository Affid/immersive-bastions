import { describe, expect, it } from "vitest";
import {
  craftChoices,
  refusalNotice,
  rememberKey,
  roomVerdict,
} from "../../src/foundry/room-craft-check.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

function room(subtype: string, flags: Record<string, unknown> = {}) {
  const world = fakeWorld();
  const { facility } = characterWithFacility(world, subtype, { size: "roomy" });
  for (const [key, value] of Object.entries(flags))
    void facility.setFlag("immersive-bastions", key, value);
  return { world, facility: facility as unknown as FacilityItem };
}

const doc = (identifier: string, system: object = {}) => ({
  type: "loot",
  uuid: `Item.${identifier}`,
  system: { identifier, ...system },
});

describe("roomVerdict", () => {
  it("leaves magic items to the category rules", () => {
    const { facility } = room("smithy");
    const magic = doc("flame-tongue", { rarity: "rare" });
    expect(roomVerdict(facility, "craft", magic, DEFAULT_SETTINGS)).toEqual({
      kind: "ok",
    });
  });

  it("refuses an unreadable item in a room with lists", () => {
    const { facility } = room("smithy");
    expect(roomVerdict(facility, "craft", null, DEFAULT_SETTINGS)).toEqual({
      kind: "refused",
      reason: { code: "unreadable" },
    });
  });

  it("passes an item the GM remembered for rooms of the type", () => {
    const { facility } = room("smithy");
    const settings = {
      ...DEFAULT_SETTINGS,
      craftAllowed: { "id:widget": ["smithy"] },
    };
    expect(roomVerdict(facility, "craft", doc("widget"), settings)).toEqual({
      kind: "ok",
    });
  });

  it("gives a harvest's number and a recipe's price", () => {
    const { facility: garden } = room("garden", { gardenTypes: ["poison"] });
    const harvest = roomVerdict(
      garden,
      "harvest",
      doc("antitoxin"),
      DEFAULT_SETTINGS,
    );
    expect(craftChoices(harvest)).toEqual({ harvestQuantity: 2 });
    const { facility: sacristy } = room("sacristy");
    const water = roomVerdict(
      sacristy,
      "craft",
      doc("holy-water"),
      DEFAULT_SETTINGS,
    );
    expect(craftChoices(water)).toEqual({ recipe: { gold: 0, days: 7 } });
    expect(craftChoices({ kind: "unlisted" })).toEqual({});
  });

  it("ignores other orders and switched-off caps", () => {
    const { facility } = room("smithy");
    expect(roomVerdict(facility, "trade", null, DEFAULT_SETTINGS).kind).toBe(
      "ok",
    );
    const off = { ...DEFAULT_SETTINGS, enforceCaps: false };
    expect(roomVerdict(facility, "craft", doc("rope"), off).kind).toBe("ok");
  });
});

describe("rememberKey", () => {
  it("keys by identifier, else by the source, else by the uuid", () => {
    expect(rememberKey(doc("widget"))).toBe("id:widget");
    expect(
      rememberKey({
        type: "loot",
        uuid: "Item.x",
        _stats: { compendiumSource: "Compendium.w.p.Item.y" },
        system: {},
      }),
    ).toBe("uuid:Compendium.w.p.Item.y");
    expect(rememberKey({ type: "loot", uuid: "Item.x", system: {} })).toBe(
      "uuid:Item.x",
    );
    expect(rememberKey(null)).toBeUndefined();
  });
});

describe("refusalNotice", () => {
  it("names the tools and rooms that make the item", () => {
    const { world, facility } = room("smithy");
    const text = refusalNotice(
      { code: "elsewhere", tools: ["weaver"], rooms: ["garden"] },
      facility,
      world.port,
    );
    expect(text).toContain("crafts.elsewhere");
    expect(text).toContain(
      "crafts.tools.weaver, immersive-bastions.crafts.rooms.garden",
    );
  });

  it("lists what the room harvests", () => {
    const { world, facility } = room("garden", { gardenTypes: ["food"] });
    world.documents.set("Compendium.dnd5e.equipment24.Item.phbagRations0000", {
      name: "Rations",
    });
    const text = refusalNotice({ code: "not-harvest" }, facility, world.port);
    expect(text).toContain("100 Rations");
  });

  it.each(["no-tools", "no-type", "unreadable"] as const)(
    "says why for %s",
    (code) => {
      const { world, facility } = room("workshop");
      expect(refusalNotice({ code }, facility, world.port)).toMatch(
        /immersive-bastions\.(crafts|caps)\./,
      );
    },
  );
});
