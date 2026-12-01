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

const view = { editable: true, native: false };

function deps(world: FakeWorld) {
  return {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    advancement: () => ({ basic: { 5: 2 }, special: { 5: 2, 9: 4 } }),
  };
}

describe("readSheetInput", () => {
  it("reads a new level 5 character with nothing chosen and no rows", () => {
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
      native: false,
      rows: [],
      level: 5,
      chosen: { basic: 0, special: 0 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
    });
    expect(model.state).toBeUndefined();
  });

  it("reads a row per facility with its picture, size and progress", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      size: "roomy",
      progress: { value: 3, max: 7, order: "craft" },
    });
    Object.assign(facility, { img: "smithy.webp" });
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

    // Assert: the free room isn't counted
    expect(model.rows.map((r) => r.facility.name)).toEqual([
      "Smithy",
      "Free room",
      "Bedroom",
    ]);
    expect(model.rows[0]).toMatchObject({
      uuid: facility.uuid,
      img: "smithy.webp",
      size: "roomy",
      progress: { value: 3, max: 7 },
    });
    expect(model.rows[1]?.progress).toBeNull();
    expect(model.chosen).toEqual({ basic: 1, special: 1 });
    expect(model.level).toBe(9);
    expect(model.state?.turn).toBe(1);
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
