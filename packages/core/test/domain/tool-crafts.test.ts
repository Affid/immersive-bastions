import { describe, expect, it } from "vitest";
import {
  canonicalId,
  focusOf,
  isWorkshopTool,
  toolMakes,
  toolsMaking,
  WORKSHOP_TOOLS,
  type CraftItem,
} from "../../src/domain/tool-crafts.ts";

function item(changes: Partial<CraftItem> = {}): CraftItem {
  return {
    identifier: "",
    type: "loot",
    kind: "gear",
    subtype: "",
    baseItem: "",
    ...changes,
  };
}

const weapon = (kind: string, baseItem: string): CraftItem =>
  item({ identifier: baseItem, type: "weapon", kind, baseItem });
const armor = (kind: string, baseItem: string): CraftItem =>
  item({ identifier: `${baseItem}-armor`, type: "equipment", kind, baseItem });
const ammo = (subtype: string): CraftItem =>
  item({ identifier: subtype, type: "consumable", kind: "ammo", subtype });

describe("WORKSHOP_TOOLS", () => {
  it("lists the eleven artisan's tools a Workshop picks from", () => {
    expect(WORKSHOP_TOOLS).toHaveLength(11);
    expect(isWorkshopTool("carpenter")).toBe(true);
    expect(isWorkshopTool("smith")).toBe(false);
    expect(isWorkshopTool("constructor")).toBe(false);
  });
});

describe("canonicalId", () => {
  it("maps the legacy pack's identifiers to dnd5e's current ones", () => {
    expect(canonicalId("hooded-lantern")).toBe("lantern-hooded");
    expect(canonicalId("iron-pot")).toBe("pot-iron");
    expect(canonicalId("basic-poison")).toBe("poison-basic");
    expect(canonicalId("rope")).toBe("rope");
  });

  it("ignores names inherited from Object", () => {
    expect(canonicalId("constructor")).toBe("constructor");
  });
});

describe("focusOf", () => {
  it("knows dnd5e's foci and holy symbols by identifier", () => {
    expect(focusOf(item({ identifier: "crystal" }))).toBe("arcane");
    expect(focusOf(item({ identifier: "arcane-focus-varies" }))).toBe("arcane");
    expect(focusOf(item({ identifier: "yew-wand" }))).toBe("druidic");
    expect(focusOf(item({ identifier: "emblem" }))).toBe("holy");
    expect(focusOf(item({ identifier: "rope" }))).toBeUndefined();
  });

  it("trusts a focus kind the caller found by uuid", () => {
    expect(focusOf(item({ identifier: "bone-orb", focus: "arcane" }))).toBe(
      "arcane",
    );
  });
});

describe("toolMakes, by identifier", () => {
  it.each([
    ["smith", "caltrops"],
    ["smith", "pot-iron"],
    ["alchemist", "perfume"],
    ["carpenter", "ram-portable"],
    ["tinker", "lantern-hooded"],
    ["weaver", "rope"],
    ["glassblower", "bottle-glass"],
    ["cook", "rations"],
  ] as const)("lets %s make %s", (tool, identifier) => {
    expect(toolMakes(tool, item({ identifier }))).toBe(true);
  });

  it("follows the legacy pack's aliases", () => {
    expect(toolMakes("tinker", item({ identifier: "hooded-lantern" }))).toBe(
      true,
    );
  });

  it("refuses an item the tool doesn't list", () => {
    expect(toolMakes("smith", item({ identifier: "rope" }))).toBe(false);
  });
});

describe("toolMakes, by kind", () => {
  it("lets Smith's Tools make melee weapons but not the wooden ones", () => {
    expect(toolMakes("smith", weapon("martialM", "longsword"))).toBe(true);
    expect(toolMakes("smith", weapon("simpleM", "dagger"))).toBe(true);
    for (const base of ["club", "greatclub", "quarterstaff", "whip"])
      expect(toolMakes("smith", weapon("simpleM", base))).toBe(false);
    expect(toolMakes("smith", weapon("martialR", "longbow"))).toBe(false);
  });

  it("lets Smith's Tools make Medium armour but Hide, and Heavy armour", () => {
    expect(toolMakes("smith", armor("medium", "breastplate"))).toBe(true);
    expect(toolMakes("smith", armor("medium", "hide"))).toBe(false);
    expect(toolMakes("smith", armor("heavy", "plate"))).toBe(true);
    expect(toolMakes("smith", armor("light", "leather"))).toBe(false);
  });

  it("matches weapons and armour by base item, whatever their name", () => {
    const spiked = { ...weapon("simpleM", "club"), identifier: "spiked-club" };
    expect(toolMakes("carpenter", spiked)).toBe(true);
    expect(toolMakes("leatherworker", armor("medium", "hide"))).toBe(true);
    expect(toolMakes("weaver", armor("light", "padded"))).toBe(true);
  });

  it("lets Woodcarver's Tools make ranged weapons but firearms and slings", () => {
    expect(toolMakes("woodcarver", weapon("martialR", "longbow"))).toBe(true);
    for (const base of ["pistol", "musket", "sling"])
      expect(toolMakes("woodcarver", weapon("martialR", base))).toBe(false);
    expect(toolMakes("tinker", weapon("martialR", "pistol"))).toBe(true);
  });

  it("matches ammunition by its kind", () => {
    expect(toolMakes("woodcarver", ammo("arrow"))).toBe(true);
    expect(toolMakes("smith", ammo("slingBullet"))).toBe(true);
    expect(toolMakes("smith", ammo("arrow"))).toBe(false);
  });

  it("matches foci and holy symbols", () => {
    expect(toolMakes("jeweler", item({ identifier: "orb" }))).toBe(true);
    expect(toolMakes("jeweler", item({ identifier: "amulet" }))).toBe(true);
    expect(toolMakes("painter", item({ identifier: "yew-wand" }))).toBe(true);
    expect(toolMakes("painter", item({ identifier: "orb" }))).toBe(false);
    expect(toolMakes("woodcarver", item({ identifier: "wand" }))).toBe(true);
  });
});

describe("toolsMaking", () => {
  it("names every tool that makes the item", () => {
    expect(toolsMaking(weapon("simpleM", "club"))).toEqual([
      "carpenter",
      "woodcarver",
    ]);
    expect(toolsMaking(item({ identifier: "antitoxin" }))).toEqual([
      "brewer",
      "herb",
    ]);
  });

  it("is empty for an item no list knows", () => {
    expect(toolsMaking(item({ identifier: "homebrew-widget" }))).toEqual([]);
  });
});
