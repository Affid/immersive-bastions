import { describe, expect, it } from "vitest";
import {
  CONSTRUCT_PACKS,
  CONSTRUCTS,
  constructOf,
  constructUuids,
} from "../../src/domain/constructs.ts";

/** The Construct Forge's list (Forge of the Artificer). */

const SWORD = "Compendium.dnd5e.actors24.Actor.mmAnimatedFlying";

describe("the Construct Forge's list", () => {
  it("has the book's eight constructs, each with its days and cost", () => {
    // Act
    const rows = CONSTRUCTS.map((c) => [c.id, c.days, c.gold]);

    // Assert
    expect(rows).toEqual([
      ["mmAnimatedArmor0", 14, 1000],
      ["mmAnimatedBroom0", 7, 250],
      ["mmAnimatedFlying", 7, 250],
      ["mmAnimatedRugOfS", 21, 2000],
      ["mmHelmedHorror00", 42, 5000],
      ["mmScarecrow00000", 14, 1000],
      ["mmShieldGuardian", 63, 25000],
      ["efaWarforgedTita", 250, 200000],
    ]);
  });

  it("says which module brings a construct no pack has", () => {
    // Act
    const needs = CONSTRUCTS.map((c) => c.needs);

    // Assert: the Titan is the book's; the others are the Monster Manual's
    expect(needs).toEqual(["mm", "mm", "mm", "mm", "mm", "mm", "mm", "efa"]);
  });

  it("looks in dnd5e's SRD first, then the Monster Manual, then the book", () => {
    expect(CONSTRUCT_PACKS).toEqual([
      "dnd5e.actors24",
      "dnd-monster-manual.actors",
      "dnd-forge-artificer.actors",
    ]);
  });
});

describe("constructUuids", () => {
  it("names the construct in each pack, in the order looked in", () => {
    // Arrange
    const sword = CONSTRUCTS[2];

    // Act
    const uuids = sword ? constructUuids(sword) : [];

    // Assert
    expect(uuids).toEqual([
      SWORD,
      "Compendium.dnd-monster-manual.actors.Actor.mmAnimatedFlying",
      "Compendium.dnd-forge-artificer.actors.Actor.mmAnimatedFlying",
    ]);
  });
});

describe("constructOf", () => {
  it("finds a listed construct in any of the three packs", () => {
    expect(constructOf(SWORD)?.gold).toBe(250);
    expect(
      constructOf("Compendium.dnd-monster-manual.actors.Actor.mmHelmedHorror00")
        ?.days,
    ).toBe(42);
    expect(
      constructOf(
        "Compendium.dnd-forge-artificer.actors.Actor.efaWarforgedTita",
      )?.gold,
    ).toBe(200000);
  });

  it("refuses a creature off the list, another pack or a broken uuid", () => {
    expect(
      constructOf("Compendium.dnd5e.actors24.Actor.mmBrownBear00000"),
    ).toBeUndefined();
    expect(
      constructOf("Compendium.world.monsters.Actor.mmShieldGuardian"),
    ).toBeUndefined();
    expect(constructOf("Actor.mmShieldGuardian")).toBeUndefined();
    expect(
      constructOf("Compendium.dnd5e.actors24.Item.mmShieldGuardian"),
    ).toBeUndefined();
    expect(constructOf(`${SWORD}.Item.x`)).toBeUndefined();
    expect(constructOf(undefined)).toBeUndefined();
    expect(constructOf(42)).toBeUndefined();
  });
});
