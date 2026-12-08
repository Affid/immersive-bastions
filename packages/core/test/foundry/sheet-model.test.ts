import { describe, expect, it } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { readSheetInput } from "../../src/foundry/sheet-model.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const view = { editable: true };

function deps(world: FakeWorld) {
  return {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    advancement: () => ({ basic: { 5: 2 }, special: { 5: 2, 9: 4 } }),
  };
}

describe("readSheetInput", () => {
  it("reads a new level 5 character with nothing chosen and no facilities", () => {
    // Arrange
    const world = fakeWorld();
    const character = new FakeActor({
      name: "Seren",
      system: { details: { level: 5 } },
    });

    // Act
    const model = readSheetInput(character, view, deps(world));

    // Assert
    expect(model).toMatchObject({
      name: "Seren",
      days: 7,
      editable: true,
      tiles: [],
      staff: { hirelings: 0, defenders: 0, defenderMax: 0 },
      level: 5,
      chosen: { basic: 0, special: 0 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
    });
    expect(model.state).toBeUndefined();
  });

  it("reads a tile per facility, and the ones dnd5e counts against its limits", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "smithy", {
      progress: { value: 3, max: 7, order: "craft", paid: true },
      hirelings: { value: ["Actor.h1", "Actor.h2"], max: 2 },
    });
    character.addItem({
      name: "Bedroom",
      type: "facility",
      system: {
        type: { value: "basic", subtype: "bedroom" },
        progress: { value: 0, max: null, order: "" },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
    character.addItem({
      name: "Free room",
      type: "facility",
      system: {
        type: { value: "special", subtype: "pub" },
        progress: { value: 0, max: null, order: "" },
        craft: { item: null, quantity: 1 },
        disabled: false,
        free: true,
      },
    });
    await ensureStorage(world, character);

    // Act
    const model = readSheetInput(character, view, deps(world));

    // Assert: the free room isn't counted against the limits
    expect(model.tiles.map((t) => [t.name, t.special, t.status])).toEqual([
      ["Smithy", true, "working"],
      ["Bedroom", false, "idle"],
      ["Free room", true, "idle"],
    ]);
    expect(model.tiles[0]?.progress).toEqual({ value: 3, max: 7 });
    expect(model.tiles[0]?.outcome).toContain(
      "immersive-bastions.console.outcome.",
    );
    expect(model.tiles[1]?.progress).toBeNull();
    expect(model.staff).toEqual({
      hirelings: 2,
      defenders: 0,
      defenderMax: 0,
    });
    expect("facilities" in model).toBe(false);
    expect(model.chosen).toEqual({ basic: 1, special: 1 });
    expect(model.level).toBe(9);
    expect(model.state?.turn).toBe(1);
  });

  it("sums the defenders and their places, and puts them on each tile with places", () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "barrack", {
      defenders: { value: ["Actor.d1", "Actor.d1"], max: 12 },
    });
    character.addItem({
      name: "Second barrack",
      type: "facility",
      system: {
        type: { value: "special", subtype: "barrack" },
        progress: { value: 0, max: null, order: "" },
        craft: { item: null, quantity: 1 },
        disabled: false,
        defenders: { value: [], max: 12 },
      },
    });
    character.addItem({
      name: "Bedroom",
      type: "facility",
      system: {
        type: { value: "basic", subtype: "bedroom" },
        progress: { value: 0, max: null, order: "" },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });

    // Act
    const model = readSheetInput(character, view, deps(world));

    // Assert
    expect(model.staff).toEqual({
      hirelings: 0,
      defenders: 2,
      defenderMax: 24,
    });
    expect(model.tiles.map((t) => t.defenders)).toEqual([
      { count: 2, max: 12 },
      { count: 0, max: 12 },
      undefined,
    ]);
  });

  it("reads a facility's trade onto its tile", () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "storehouse", {
      trade: { stock: { value: 120, max: 500 }, profit: 10 },
    });

    // Act
    const model = readSheetInput(character, view, deps(world));

    // Assert
    expect(model.tiles[0]?.trade).toEqual([
      'immersive-bastions.trade.goodsProfit {"value":"120","max":"500","profit":"10"}',
    ]);
  });

  it("reads dnd5e's own slot table when none is given", () => {
    // Arrange
    const world = fakeWorld();
    const character = new FakeActor({ system: { details: { level: 9 } } });
    const g = globalThis as { CONFIG?: unknown };
    g.CONFIG = {
      DND5E: {
        facilities: { advancement: { basic: { 5: 2 }, special: { 9: 4 } } },
      },
    };

    // Act
    const { port, settings, gm } = deps(world);
    const model = readSheetInput(character, view, { port, settings, gm });
    delete g.CONFIG;

    // Assert
    expect(model.advancement).toEqual({
      basic: { 5: 2 },
      special: { 9: 4 },
    });
  });
});
