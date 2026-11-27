import { describe, expect, it } from "vitest";
import {
  guessCategory,
  indexTables,
  linkedUuids,
  resolveCategory,
  type CategoryItem,
} from "../../src/foundry/categories.ts";

const DMG = "Compendium.dnd-dungeon-masters-guide.equipment.Item";

const tables = [
  {
    name: "Armaments - Uncommon",
    results: [
      { description: `@UUID[${DMG}.dmgMithralArmor0]{Mithral Armor}` },
      { description: null },
    ],
  },
  {
    name: "Implements - Common",
    results: [{ description: `@UUID[${DMG}.dmgRopeOfMending]{Rope}` }],
  },
  {
    name: "Gemstones - 10 GP",
    results: [{ description: `@UUID[${DMG}.gem]` }],
  },
];

const item = (overrides: Partial<CategoryItem> = {}): CategoryItem => ({
  uuid: "Actor.a.Item.i",
  name: "Mystery",
  type: "equipment",
  subtype: "wondrous",
  ...overrides,
});

describe("linkedUuids", () => {
  it("finds every @UUID link in a text", () => {
    expect(linkedUuids("a @UUID[A.b]{x} and @UUID[C.d]")).toEqual([
      "A.b",
      "C.d",
    ]);
  });
});

describe("indexTables", () => {
  it("maps items in the category tables to their category", () => {
    const index = indexTables(tables);

    expect(index.get(`${DMG}.dmgMithralArmor0`)).toBe("armaments");
    expect(index.get(`${DMG}.dmgRopeOfMending`)).toBe("implements");
    expect(index.has(`${DMG}.gem`)).toBe(false);
  });
});

describe("guessCategory", () => {
  it.each([
    [{ type: "weapon", subtype: "martialM" }, "armaments"],
    [{ type: "equipment", subtype: "heavy" }, "armaments"],
    [{ type: "consumable", subtype: "ammo" }, "armaments"],
    [{ type: "consumable", subtype: "wand" }, "arcana"],
    [{ type: "equipment", subtype: "wondrous" }, undefined],
  ] as const)("guesses %o as %s", (types, expected) => {
    expect(guessCategory(item(types))).toBe(expected);
  });
});

describe("resolveCategory", () => {
  const lookup = { overrides: {}, tables: indexTables(tables) };

  it("uses the DMG table for the compendium item or a copy of it", () => {
    expect(
      resolveCategory(item({ uuid: `${DMG}.dmgRopeOfMending` }), lookup),
    ).toBe("implements");
    expect(
      resolveCategory(item({ sourceUuid: `${DMG}.dmgRopeOfMending` }), lookup),
    ).toBe("implements");
  });

  it("lets the GM's override win, by uuid or by name", () => {
    const withOverrides = {
      ...lookup,
      overrides: {
        mystery: "relics" as const,
        [`${DMG}.dmgRopeOfMending`]: "arcana" as const,
      },
    };

    expect(resolveCategory(item(), withOverrides)).toBe("relics");
    expect(
      resolveCategory(
        item({ uuid: `${DMG}.dmgRopeOfMending`, name: "Rope" }),
        withOverrides,
      ),
    ).toBe("arcana");
  });

  it("falls back to a guess, and to nothing", () => {
    expect(resolveCategory(item({ type: "weapon" }), lookup)).toBe("armaments");
    expect(resolveCategory(item(), lookup)).toBeUndefined();
  });
});
