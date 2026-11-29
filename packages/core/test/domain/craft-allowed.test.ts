import { describe, expect, it } from "vitest";
import {
  craftKey,
  isRemembered,
  readCraftAllowed,
  remember,
} from "../../src/domain/craft-allowed.ts";

describe("craftKey", () => {
  it("keys an item by its identifier, else by its source", () => {
    expect(craftKey("hooded-lantern", undefined)).toBe("id:lantern-hooded");
    expect(craftKey("", "Compendium.world.gear.Item.abc")).toBe(
      "uuid:Compendium.world.gear.Item.abc",
    );
    expect(craftKey("", undefined)).toBeUndefined();
  });

  it("refuses keys that are too long", () => {
    expect(craftKey("x".repeat(300), undefined)).toBeUndefined();
  });
});

describe("readCraftAllowed", () => {
  it("reads the GM's items and the room types they're allowed in", () => {
    expect(readCraftAllowed({ "id:widget": ["smithy", "workshop"] })).toEqual({
      "id:widget": ["smithy", "workshop"],
    });
  });

  it("drops what isn't a key or a room type", () => {
    expect(
      readCraftAllowed({
        widget: ["smithy"],
        "id:gear": ["smithy", 5, "bad type!", "smithy"],
        "id:none": [],
        "id:odd": "smithy",
      }),
    ).toEqual({ "id:gear": ["smithy"] });
    expect(readCraftAllowed(null)).toEqual({});
    expect(readCraftAllowed([])).toEqual({});
  });
});

describe("remember and isRemembered", () => {
  it("adds a room type to an item without changing the old map", () => {
    const before = readCraftAllowed({ "id:widget": ["smithy"] });
    const after = remember(before, "id:widget", "workshop");
    expect(after).toEqual({ "id:widget": ["smithy", "workshop"] });
    expect(before).toEqual({ "id:widget": ["smithy"] });
    expect(isRemembered(after, "id:widget", "workshop")).toBe(true);
    expect(isRemembered(after, "id:widget", "laboratory")).toBe(false);
    expect(isRemembered(after, "id:other", "smithy")).toBe(false);
  });

  it("keeps a map that already holds the pair", () => {
    const map = readCraftAllowed({ "id:widget": ["smithy"] });
    expect(remember(map, "id:widget", "smithy")).toBe(map);
  });

  it("ignores names inherited from Object", () => {
    expect(isRemembered({}, "constructor", "smithy")).toBe(false);
  });
});
