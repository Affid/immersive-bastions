import { describe, expect, it } from "vitest";
import {
  checkHarvest,
  checkRoomCraft,
  harvestYields,
  listsCrafts,
  roomTools,
  type CraftRoom,
} from "../../src/domain/room-crafts.ts";
import type { CraftItem } from "../../src/domain/tool-crafts.ts";

function item(identifier: string, changes: Partial<CraftItem> = {}): CraftItem {
  return {
    identifier,
    type: "loot",
    kind: "gear",
    subtype: "",
    baseItem: "",
    ...changes,
  };
}

function room(subtype: string, changes: Partial<CraftRoom> = {}): CraftRoom {
  return { subtype, workshopTools: [], remembered: false, ...changes };
}

describe("listsCrafts", () => {
  it("covers the DMG's craft rooms with lists", () => {
    for (const subtype of [
      "smithy",
      "workshop",
      "laboratory",
      "arcaneStudy",
      "sanctuary",
      "sacristy",
    ])
      expect(listsCrafts(subtype)).toBe(true);
  });

  it("leaves the Scriptorium and the GM's own rooms open", () => {
    expect(listsCrafts("scriptorium")).toBe(false);
    expect(listsCrafts("myForge")).toBe(false);
    expect(listsCrafts("constructor")).toBe(false);
  });
});

describe("roomTools", () => {
  it("gives the Smithy and Laboratory their tool, the Workshop its picks", () => {
    expect(roomTools(room("smithy"))).toEqual(["smith"]);
    expect(roomTools(room("laboratory"))).toEqual(["alchemist"]);
    expect(
      roomTools(room("workshop", { workshopTools: ["mason", "tinker"] })),
    ).toEqual(["mason", "tinker"]);
    expect(roomTools(room("arcaneStudy"))).toEqual([]);
  });
});

describe("checkRoomCraft", () => {
  it("allows what the room's tool makes", () => {
    expect(checkRoomCraft(item("caltrops"), room("smithy"))).toEqual({
      kind: "ok",
    });
    expect(
      checkRoomCraft(
        item("rope"),
        room("workshop", { workshopTools: ["weaver"] }),
      ),
    ).toEqual({ kind: "ok" });
  });

  it("refuses another tool's item, naming the tools and rooms", () => {
    expect(checkRoomCraft(item("rope"), room("smithy"))).toEqual({
      kind: "elsewhere",
      tools: ["weaver"],
      rooms: [],
    });
    expect(checkRoomCraft(item("rations"), room("smithy"))).toEqual({
      kind: "elsewhere",
      tools: ["cook"],
      rooms: ["garden"],
    });
    expect(checkRoomCraft(item("book"), room("smithy"))).toEqual({
      kind: "elsewhere",
      tools: [],
      rooms: ["arcaneStudy"],
    });
  });

  it("sends an item no list knows to the GM", () => {
    expect(checkRoomCraft(item("homebrew-widget"), room("smithy"))).toEqual({
      kind: "unlisted",
    });
    expect(checkRoomCraft(item(""), room("smithy"))).toEqual({
      kind: "unlisted",
    });
  });

  it("allows an item the GM remembered for rooms of this type", () => {
    expect(
      checkRoomCraft(
        item("homebrew-widget"),
        room("smithy", { remembered: true }),
      ),
    ).toEqual({ kind: "ok" });
  });

  it("asks a Workshop with no tools to pick them first", () => {
    expect(checkRoomCraft(item("rope"), room("workshop"))).toEqual({
      kind: "no-tools",
    });
  });

  it("prices the Laboratory's poisons at half price in 7 days", () => {
    expect(checkRoomCraft(item("torpor"), room("laboratory"))).toEqual({
      kind: "ok",
      recipe: { gold: "half-price", days: 7 },
    });
    expect(checkRoomCraft(item("perfume"), room("laboratory"))).toEqual({
      kind: "ok",
    });
    expect(checkRoomCraft(item("malice"), room("laboratory"))).toEqual({
      kind: "elsewhere",
      tools: [],
      rooms: ["greenhouse"],
    });
  });

  it("gives the Arcane Study a free focus and a 10 gp book", () => {
    const study = room("arcaneStudy");
    expect(checkRoomCraft(item("crystal"), study)).toEqual({
      kind: "ok",
      recipe: { gold: 0, days: 7 },
    });
    expect(checkRoomCraft(item("book"), study)).toEqual({
      kind: "ok",
      recipe: { gold: 10, days: 7 },
    });
    expect(checkRoomCraft(item("rope"), study).kind).toBe("elsewhere");
  });

  it("gives the Sanctuary a wooden staff or a holy symbol, free", () => {
    const sanctuary = room("sanctuary");
    const free = { kind: "ok", recipe: { gold: 0, days: 7 } };
    expect(checkRoomCraft(item("wooden-staff"), sanctuary)).toEqual(free);
    expect(checkRoomCraft(item("amulet"), sanctuary)).toEqual(free);
    expect(checkRoomCraft(item("yew-wand"), sanctuary).kind).toBe("elsewhere");
  });

  it("gives the Sacristy free Holy Water", () => {
    expect(checkRoomCraft(item("holy-water"), room("sacristy"))).toEqual({
      kind: "ok",
      recipe: { gold: 0, days: 7 },
    });
  });

  it("leaves rooms with no lists alone", () => {
    expect(checkRoomCraft(item("rope"), room("scriptorium"))).toEqual({
      kind: "ok",
    });
  });
});

describe("checkHarvest", () => {
  it("sets a Garden's harvest to its type's number", () => {
    const food = { subtype: "garden", gardenTypes: ["food"] } as const;
    expect(checkHarvest("rations", food)).toEqual({
      kind: "ok",
      quantity: 100,
    });
    const herb = { subtype: "garden", gardenTypes: ["herb"] } as const;
    expect(checkHarvest("potion-of-healing", herb)).toEqual({
      kind: "ok",
      quantity: 1,
    });
    expect(checkHarvest("healers-kit", herb)).toEqual({
      kind: "ok",
      quantity: 10,
    });
  });

  it("refuses an item the Garden's type doesn't give", () => {
    const food = { subtype: "garden", gardenTypes: ["food"] } as const;
    expect(checkHarvest("perfume", food)).toEqual({ kind: "not-harvest" });
  });

  it("follows aliases", () => {
    const poison = { subtype: "garden", gardenTypes: ["poison"] } as const;
    expect(checkHarvest("basic-poison", poison)).toEqual({
      kind: "ok",
      quantity: 1,
    });
  });

  it("lets a Vast Garden harvest from either type, doubling a shared one", () => {
    const two = { subtype: "garden", gardenTypes: ["food", "herb"] } as const;
    expect(checkHarvest("rations", two)).toEqual({ kind: "ok", quantity: 100 });
    expect(checkHarvest("healers-kit", two)).toEqual({
      kind: "ok",
      quantity: 10,
    });
    const same = { subtype: "garden", gardenTypes: ["herb", "herb"] } as const;
    expect(checkHarvest("healers-kit", same)).toEqual({
      kind: "ok",
      quantity: 20,
    });
  });

  it("asks a Garden with no type to pick one first", () => {
    expect(
      checkHarvest("rations", { subtype: "garden", gardenTypes: [] }),
    ).toEqual({ kind: "no-type" });
  });

  it("gives the Greenhouse one potion or one of four poisons", () => {
    const greenhouse = { subtype: "greenhouse", gardenTypes: [] } as const;
    expect(checkHarvest("greater-potion-of-healing", greenhouse)).toEqual({
      kind: "ok",
      quantity: 1,
    });
    expect(checkHarvest("truth-serum", greenhouse)).toEqual({
      kind: "ok",
      quantity: 1,
    });
    expect(checkHarvest("torpor", greenhouse)).toEqual({
      kind: "not-harvest",
    });
  });

  it("leaves the Reliquary and the GM's own rooms alone", () => {
    expect(
      checkHarvest("amulet", { subtype: "reliquary", gardenTypes: [] }),
    ).toEqual({ kind: "ok" });
    expect(checkHarvest("x", { subtype: "myGrove", gardenTypes: [] })).toEqual({
      kind: "ok",
    });
  });
});

describe("harvestYields", () => {
  it("lists what a room harvests, with dnd5e's items to show", () => {
    const yields = harvestYields({
      subtype: "garden",
      gardenTypes: ["poison"],
    });
    expect(yields.map((y) => [y.id, y.quantity])).toEqual([
      ["antitoxin", 2],
      ["poison-basic", 1],
    ]);
    expect(yields[0]?.uuid).toBe(
      "Compendium.dnd5e.equipment24.Item.phbagAntitoxin00",
    );
  });

  it("merges a Vast Garden's two types", () => {
    const yields = harvestYields({
      subtype: "garden",
      gardenTypes: ["herb", "herb"],
    });
    expect(yields.map((y) => [y.id, y.quantity])).toEqual([
      ["healers-kit", 20],
      ["potion-of-healing", 2],
    ]);
  });

  it("is empty for rooms without a harvest list", () => {
    expect(harvestYields({ subtype: "reliquary", gardenTypes: [] })).toEqual(
      [],
    );
  });
});
