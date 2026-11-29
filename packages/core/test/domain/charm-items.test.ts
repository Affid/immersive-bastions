import { describe, expect, it } from "vitest";
import {
  isItemUuid,
  pickOf,
  readCharmPicks,
  storedPicks,
  withPick,
} from "../../src/domain/charm-items.ts";

describe("isItemUuid", () => {
  it("accepts a compendium or world item, nothing embedded", () => {
    expect(
      isItemUuid("Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgX1"),
    ).toBe(true);
    expect(isItemUuid("Item.abc123")).toBe(true);
    expect(isItemUuid("Actor.a1.Item.b1")).toBe(false);
    expect(isItemUuid("Compendium.x.y.Actor.z")).toBe(false);
    expect(isItemUuid(`Item.${"a".repeat(65)}`)).toBe(false);
    expect(isItemUuid(5)).toBe(false);
  });
});

describe("readCharmPicks", () => {
  it("keeps known charms with item uuids", () => {
    // Arrange
    const raw = {
      items: {
        sanctum: "Item.abc",
        heroism: "Compendium.a.b.Item.c",
        workshop: "Item.def",
        darkvision: "Actor.x",
      },
    };

    // Act
    const picks = readCharmPicks(raw);

    // Assert
    expect(picks).toEqual({
      sanctum: "Item.abc",
      heroism: "Compendium.a.b.Item.c",
    });
    expect(pickOf(picks, "sanctum")).toBe("Item.abc");
    expect(pickOf(picks, "vitality")).toBeUndefined();
  });

  it("reads nothing from a broken setting", () => {
    expect(readCharmPicks(null)).toEqual({});
    expect(readCharmPicks({ items: [] })).toEqual({});
    expect(readCharmPicks({})).toEqual({});
  });
});

describe("withPick and storedPicks", () => {
  it("sets and clears one charm without changing the others", () => {
    const before = readCharmPicks({ items: { sanctum: "Item.a" } });
    const after = withPick(before, "heroism", "Item.b");
    expect(after).toEqual({ sanctum: "Item.a", heroism: "Item.b" });
    expect(before).toEqual({ sanctum: "Item.a" });
    expect(withPick(after, "sanctum", null)).toEqual({ heroism: "Item.b" });
    expect(storedPicks(after)).toEqual({
      items: { sanctum: "Item.a", heroism: "Item.b" },
    });
  });
});
