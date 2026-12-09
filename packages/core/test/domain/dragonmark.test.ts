import { describe, expect, it } from "vitest";
import {
  favorRefused,
  houseFaction,
  readFavorAt,
  readHouse,
  renownWith,
} from "../../src/domain/dragonmark.ts";
import {
  HOUSES,
  isHouse,
  markHouse,
} from "../../src/domain/dragonmark-marks.ts";
import {
  hasDragonmark,
  outpostSlot,
} from "../../src/domain/dragonmark-slot.ts";

const renown = (modifiers: readonly object[]) => ({
  type: "renown",
  system: { modifiers },
});

const feat = (identifier: string, subtype: string) => ({
  type: "feat",
  system: { identifier, type: { value: "feat", subtype } },
});

describe("the dragonmarked houses", () => {
  it("are the thirteen the window offers", () => {
    // Act and assert
    expect(HOUSES).toHaveLength(13);
    expect(isHouse("cannith")).toBe(true);
    expect(isHouse("thuranni")).toBe(true);
    expect(isHouse("tarkanan")).toBe(false);
    expect(isHouse(["cannith"])).toBe(false);
  });

  it("are read from a flag as a lower-case word, which the entry checks", () => {
    // Act and assert
    expect(HOUSES.every((house) => readHouse(house) === house)).toBe(true);
    expect(readHouse("House Cannith")).toBeUndefined();
    expect(readHouse("../cannith")).toBeUndefined();
    expect(readHouse("")).toBeUndefined();
    expect(readHouse(7)).toBeUndefined();
  });

  it("make the faction dnd5e makes of the house's name", () => {
    expect(houseFaction("cannith")).toBe("house-cannith");
  });
});

describe("renownWith", () => {
  it("sums the renown items' modifiers for the faction, as dnd5e does", () => {
    // Arrange
    const items = [
      renown([{ faction: "house-cannith", value: 10 }]),
      renown([
        { faction: "house-cannith", value: 2 },
        { faction: "house-orien", value: 5 },
      ]),
      { type: "feat", system: { modifiers: [{ faction: "house-cannith" }] } },
      renown([{ faction: "house-cannith", value: "9" }]),
      { type: "renown", system: null },
    ];

    // Act and assert
    expect(renownWith(items, "house-cannith")).toBe(12);
    expect(renownWith(items, "house-orien")).toBe(5);
    expect(renownWith(items, "house-sivis")).toBe(0);
  });
});

describe("House Favor's renown", () => {
  it("is read as a whole number within limits", () => {
    expect(readFavorAt(12)).toBe(12);
    expect(readFavorAt(0)).toBe(0);
    expect(readFavorAt(1.5)).toBeUndefined();
    expect(readFavorAt("12")).toBeUndefined();
    expect(readFavorAt(1e9)).toBeUndefined();
  });

  it("refuses the favor until the renown with the house is higher", () => {
    expect(favorRefused(undefined, 0)).toBe(false);
    expect(favorRefused(12, 12)).toBe(true);
    expect(favorRefused(12, 11)).toBe(true);
    expect(favorRefused(12, 13)).toBe(false);
  });
});

describe("the owner's dragonmark", () => {
  it("is a feat of subtype dragonmark", () => {
    // Arrange
    const items = [
      feat("mark-making", "dragonmark"),
      feat("greater-making", "general"),
      feat("aberrant-dragonmark", "dragonmark"),
      { type: "spell", system: { type: { subtype: "dragonmark" } } },
      { type: "feat", system: null },
    ];

    // Act and assert
    expect(hasDragonmark(items)).toBe(true);
    expect(hasDragonmark(items.slice(1, 2))).toBe(false);
    expect(hasDragonmark(items.slice(3))).toBe(false);
  });
});

describe("markHouse", () => {
  const marks = (...ids: string[]) => ids.map((id) => feat(id, "dragonmark"));

  it("is the house of the owner's mark when only one house has it", () => {
    expect(markHouse(marks("mark-making"))).toBe("cannith");
    expect(markHouse(marks("mark-finding"))).toBe("tharashk");
    expect(markHouse(marks("mark-making", "aberrant-dragonmark"))).toBe(
      "cannith",
    );
  });

  it("is none for the Mark of Shadow, two marks of two houses, or no mark", () => {
    expect(markHouse(marks("mark-shadow"))).toBeUndefined();
    expect(markHouse(marks("mark-making", "mark-storm"))).toBeUndefined();
    expect(markHouse(marks("aberrant-dragonmark"))).toBeUndefined();
    expect(markHouse([])).toBeUndefined();
  });

  it("reads only feats", () => {
    const spell = { type: "spell", system: { identifier: "mark-making" } };
    expect(markHouse([spell, { type: "feat", system: null }])).toBeUndefined();
  });
});

describe("outpostSlot", () => {
  const rest = {
    kind: "long" as const,
    atBastion: true,
    usable: true,
    marked: true,
    held: false,
  };

  it("gives the slot after a long rest at the bastion with a Dragonmark feat", () => {
    expect(outpostSlot(rest)).toBe("give");
  });

  it("keeps a slot already held after a long rest at the bastion", () => {
    expect(outpostSlot({ ...rest, held: true })).toBe("keep");
  });

  it("takes it off after a long rest elsewhere, or with no feat or room", () => {
    expect(outpostSlot({ ...rest, held: true, atBastion: false })).toBe("end");
    expect(outpostSlot({ ...rest, held: true, marked: false })).toBe("end");
    expect(outpostSlot({ ...rest, held: true, usable: false })).toBe("end");
  });

  it("does nothing on a short rest, or with nothing to give or end", () => {
    expect(outpostSlot({ ...rest, kind: "short" })).toBe("none");
    expect(outpostSlot({ ...rest, kind: "short", held: true })).toBe("none");
    expect(outpostSlot({ ...rest, atBastion: false })).toBe("none");
  });
});
