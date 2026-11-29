import { describe, expect, it } from "vitest";
import {
  candidateFrom,
  categoryItemOf,
  craftItemOf,
  isMagicDoc,
} from "../../src/foundry/candidate.ts";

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

describe("craftItemOf (M6 part 4)", () => {
  it("reads what the tool lists match on", () => {
    expect(
      craftItemOf({
        type: "weapon",
        system: {
          identifier: "longsword",
          type: { value: "martialM", baseItem: "longsword" },
        },
      }),
    ).toEqual({
      identifier: "longsword",
      type: "weapon",
      kind: "martialM",
      subtype: "",
      baseItem: "longsword",
    });
  });

  it("falls back on dnd5e's identifier made from the name", () => {
    const item = { type: "loot", identifier: "rope", system: { type: {} } };
    expect(craftItemOf(item)?.identifier).toBe("rope");
  });

  it("is undefined for anything but an item with system data", () => {
    expect(craftItemOf(null)).toBeUndefined();
    expect(craftItemOf({ type: "loot" })).toBeUndefined();
  });
});

describe("isMagicDoc", () => {
  it("counts the magical property or any rarity", () => {
    expect(isMagicDoc({ system: { properties: ["mgc"] } })).toBe(true);
    expect(isMagicDoc({ system: { rarity: "common" } })).toBe(true);
    expect(isMagicDoc({ system: { properties: [] } })).toBe(false);
    expect(isMagicDoc(null)).toBe(false);
  });
});
