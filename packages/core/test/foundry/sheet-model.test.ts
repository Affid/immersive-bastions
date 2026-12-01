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
      facilities: 0,
      level: 5,
      chosen: { basic: 0, special: 0 },
      advancement: { basic: { 5: 2 }, special: { 5: 2, 9: 4 } },
    });
    expect(model.state).toBeUndefined();
  });

  it("counts the facilities, and the ones dnd5e counts against its limits", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "smithy");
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
    expect(model.facilities).toBe(3);
    expect("rows" in model).toBe(false);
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
