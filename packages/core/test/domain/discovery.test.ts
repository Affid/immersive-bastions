import { describe, expect, it } from "vitest";
import {
  SCROLL_LEVELS,
  isDiscoveryPotion,
  isScrollSpell,
} from "../../src/domain/discovery.ts";

const potion = (overrides: Record<string, unknown> = {}) => ({
  type: "consumable",
  system: { type: { value: "potion" }, rarity: "uncommon", ...overrides },
});

describe("isDiscoveryPotion", () => {
  it("takes an Uncommon potion", () => {
    expect(isDiscoveryPotion(potion())).toBe(true);
  });

  it.each([
    ["a common potion", potion({ rarity: "common" })],
    ["a rare potion", potion({ rarity: "rare" })],
    ["a potion with no rarity", potion({ rarity: "" })],
    ["an Uncommon scroll", potion({ type: { value: "scroll" } })],
    [
      "an Uncommon wand",
      {
        type: "consumable",
        system: { type: { value: "wand" }, rarity: "uncommon" },
      },
    ],
    [
      "Uncommon equipment",
      {
        type: "equipment",
        system: { type: { value: "potion" }, rarity: "uncommon" },
      },
    ],
    ["no system data", { type: "consumable" }],
  ])("refuses %s", (_label, item) => {
    expect(isDiscoveryPotion(item)).toBe(false);
  });
});

describe("isScrollSpell", () => {
  it.each([2, 3])("takes a spell of level %i (an Uncommon scroll)", (level) => {
    expect(isScrollSpell({ type: "spell", system: { level } })).toBe(true);
  });

  it.each([0, 1, 4, 9])("refuses a spell of level %i", (level) => {
    expect(isScrollSpell({ type: "spell", system: { level } })).toBe(false);
  });

  it("refuses an item that isn't a spell", () => {
    expect(isScrollSpell({ type: "consumable", system: { level: 2 } })).toBe(
      false,
    );
  });

  it("names the levels it takes", () => {
    expect(SCROLL_LEVELS).toEqual({ min: 2, max: 3 });
  });
});
