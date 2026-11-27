import { describe, expect, it } from "vitest";
import { candidateFrom, categoryItemOf } from "../../src/foundry/candidate.ts";

const noCategory = () => undefined;

describe("candidateFrom", () => {
  it("reads an ordinary item as not magic", () => {
    const doc = {
      uuid: "Item.a",
      name: "Longsword",
      type: "weapon",
      system: {
        rarity: "",
        properties: new Set(["ver"]),
        type: { value: "martialM" },
      },
    };

    expect(candidateFrom(doc, noCategory)).toEqual({
      name: "Longsword",
      isMagic: false,
      rarity: "",
      castsSpells: false,
    });
  });

  it("reads a magic item with its rarity, category and spell casting", () => {
    // Arrange
    const doc = {
      uuid: "Item.b",
      name: "Wand of Web",
      type: "consumable",
      system: {
        rarity: "uncommon",
        properties: ["mgc"],
        type: { value: "wand" },
        activities: new Map([["x", { type: "cast" }]]),
      },
    };

    // Act
    const candidate = candidateFrom(doc, () => "arcana");

    // Assert
    expect(candidate).toEqual({
      name: "Wand of Web",
      isMagic: true,
      rarity: "uncommon",
      castsSpells: true,
      category: "arcana",
    });
  });

  it("reads a spell scroll's level from dnd5e's flag", () => {
    const doc = {
      uuid: "Item.c",
      name: "Spell Scroll: Fireball",
      type: "consumable",
      flags: { dnd5e: { spellLevel: { value: 3, base: 3 } } },
      system: {
        rarity: "uncommon",
        properties: ["mgc"],
        type: { value: "scroll" },
        activities: { x: { type: "cast" } },
      },
    };

    expect(candidateFrom(doc, noCategory)).toEqual({
      name: "Spell Scroll: Fireball",
      isMagic: true,
      rarity: "uncommon",
      castsSpells: false,
      scroll: { level: 3 },
    });
  });

  it("returns undefined for something that isn't an item", () => {
    expect(candidateFrom(null, noCategory)).toBeUndefined();
    expect(candidateFrom({ name: "index entry" }, noCategory)).toBeUndefined();
  });
});

describe("categoryItemOf", () => {
  it("reads the compendium source from _stats, then from the old flag", () => {
    const fromStats = {
      uuid: "Actor.x.Item.y",
      name: "Rope",
      type: "equipment",
      _stats: { compendiumSource: "Compendium.p.Item.rope" },
      system: { type: { value: "wondrous" } },
    };
    const fromFlag = {
      ...fromStats,
      _stats: {},
      flags: { core: { sourceId: "Compendium.p.Item.old" } },
    };

    expect(categoryItemOf(fromStats)?.sourceUuid).toBe(
      "Compendium.p.Item.rope",
    );
    expect(categoryItemOf(fromFlag)?.sourceUuid).toBe("Compendium.p.Item.old");
    expect(
      categoryItemOf({ ...fromStats, _stats: {} })?.sourceUuid,
    ).toBeUndefined();
  });
});
