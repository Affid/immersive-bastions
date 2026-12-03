import { describe, expect, it } from "vitest";
import {
  checkCraftCaps,
  facilityCategory,
  type CraftCandidate,
} from "../../src/domain/caps.ts";

const longsword: CraftCandidate = {
  name: "Longsword",
  isMagic: false,
  rarity: "",
  castsSpells: false,
};
const plusOne: CraftCandidate = {
  name: "+1 Longsword",
  isMagic: true,
  rarity: "uncommon",
  castsSpells: false,
  category: "armaments",
};

describe("facilityCategory", () => {
  it.each([
    ["smithy", "armaments"],
    ["workshop", "implements"],
    ["arcaneStudy", "arcana"],
    ["sacristy", "relics"],
  ] as const)("maps %s to %s", (subtype, category) => {
    expect(facilityCategory(subtype)).toBe(category);
  });

  it("has no category for other facilities", () => {
    expect(facilityCategory("garden")).toBeUndefined();
  });
});

describe("checkCraftCaps for magic items", () => {
  it("allows an Uncommon armament from a level 9 owner's Smithy", () => {
    expect(
      checkCraftCaps(plusOne, { facility: "smithy", ownerLevel: 9 }),
    ).toEqual([]);
  });

  it("refuses magic items before level 9", () => {
    expect(
      checkCraftCaps(plusOne, { facility: "smithy", ownerLevel: 8 }),
    ).toEqual([{ code: "owner-level", required: 9 }]);
  });

  it.each(["rare", "veryRare", "legendary", "artifact"])(
    "refuses a %s item at any level",
    (rarity) => {
      expect(
        checkCraftCaps(
          { ...plusOne, rarity },
          { facility: "smithy", ownerLevel: 20 },
        ),
      ).toEqual([{ code: "rarity", allowed: ["common", "uncommon"] }]);
    },
  );

  it("refuses an item from another facility's category", () => {
    expect(
      checkCraftCaps(
        { ...plusOne, category: "arcana" },
        { facility: "smithy", ownerLevel: 9 },
      ),
    ).toEqual([{ code: "category", required: "armaments" }]);
  });

  it("asks for a category when it isn't known", () => {
    const uncategorised: CraftCandidate = {
      name: plusOne.name,
      isMagic: true,
      rarity: "uncommon",
      castsSpells: false,
    };

    expect(
      checkCraftCaps(uncategorised, { facility: "smithy", ownerLevel: 9 }),
    ).toEqual([{ code: "category-unknown", required: "armaments" }]);
  });

  it("warns that a spell-casting item needs the owner to craft it", () => {
    expect(
      checkCraftCaps(
        { ...plusOne, castsSpells: true },
        { facility: "smithy", ownerLevel: 9 },
      ),
    ).toEqual([{ code: "owner-crafts" }]);
  });
});

describe("checkCraftCaps for ordinary items", () => {
  it("allows them at any level", () => {
    expect(
      checkCraftCaps(longsword, { facility: "smithy", ownerLevel: 5 }),
    ).toEqual([]);
  });
});

describe("checkCraftCaps for spell scrolls", () => {
  const scroll = (level: number, lists: readonly string[]): CraftCandidate => ({
    name: "Spell Scroll",
    isMagic: true,
    rarity: level <= 1 ? "common" : "uncommon",
    castsSpells: false,
    scroll: { level, lists },
  });

  it("allows a Wizard or Cleric spell of level 3 or lower", () => {
    expect(
      checkCraftCaps(scroll(3, ["wizard"]), {
        facility: "scriptorium",
        ownerLevel: 9,
      }),
    ).toEqual([]);
  });

  it("refuses a spell above level 3", () => {
    expect(
      checkCraftCaps(scroll(4, ["cleric"]), {
        facility: "scriptorium",
        ownerLevel: 9,
      }),
    ).toEqual([{ code: "scroll-level", allowed: 3 }]);
  });

  it("refuses a spell on neither list", () => {
    expect(
      checkCraftCaps(scroll(1, ["druid"]), {
        facility: "scriptorium",
        ownerLevel: 9,
      }),
    ).toEqual([{ code: "scroll-list", allowed: ["cleric", "wizard"] }]);
  });

  it("skips the list check when the spell's lists aren't known", () => {
    const unknownLists: CraftCandidate = {
      name: "Spell Scroll",
      isMagic: true,
      rarity: "common",
      castsSpells: false,
      scroll: { level: 1 },
    };

    expect(
      checkCraftCaps(unknownLists, { facility: "scriptorium", ownerLevel: 9 }),
    ).toEqual([]);
  });

  it("refuses magic items other than scrolls", () => {
    expect(
      checkCraftCaps(plusOne, { facility: "scriptorium", ownerLevel: 9 }),
    ).toEqual([{ code: "scroll-only" }]);
  });
});

describe("checkCraftCaps for facilities without rules here", () => {
  it("leaves the GM's own facilities alone", () => {
    expect(
      checkCraftCaps(
        { ...plusOne, rarity: "legendary" },
        { facility: "homebrewForge", ownerLevel: 1 },
      ),
    ).toEqual([]);
  });
});

describe("checkCraftCaps in rooms that make no magic items", () => {
  it.each(["laboratory", "sanctuary"])(
    "refuses a magic item in the %s",
    (facility) => {
      expect(checkCraftCaps(plusOne, { facility, ownerLevel: 20 })).toEqual([
        { code: "no-magic" },
      ]);
    },
  );

  it("leaves ordinary items and other rooms alone", () => {
    expect(
      checkCraftCaps(longsword, { facility: "laboratory", ownerLevel: 1 }),
    ).toEqual([]);
    expect(
      checkCraftCaps(plusOne, { facility: "myForge", ownerLevel: 1 }),
    ).toEqual([]);
  });
});

describe("checkCraftCaps at the Artificer's Forge (docs/PLAN.md 8.13)", () => {
  const forge = { facility: "artificers-forge", ownerLevel: 13 };

  it("allows a Common or Uncommon magic item of any kind", () => {
    expect(checkCraftCaps(plusOne, forge)).toEqual([]);
    expect(checkCraftCaps({ ...plusOne, category: "relics" }, forge)).toEqual(
      [],
    );
    const uncategorized: CraftCandidate = {
      name: "Unknown trinket",
      isMagic: true,
      rarity: "common",
      castsSpells: false,
    };
    expect(checkCraftCaps(uncategorized, forge)).toEqual([]);
  });

  it("refuses a Rare item", () => {
    expect(checkCraftCaps({ ...plusOne, rarity: "rare" }, forge)).toEqual([
      { code: "rarity", allowed: ["common", "uncommon"] },
    ]);
  });

  it("refuses anything ordinary", () => {
    expect(checkCraftCaps(longsword, forge)).toEqual([{ code: "magic-only" }]);
  });

  it("asks nothing of the owner: its hirelings have the spells prepared", () => {
    expect(checkCraftCaps({ ...plusOne, castsSpells: true }, forge)).toEqual(
      [],
    );
  });
});
