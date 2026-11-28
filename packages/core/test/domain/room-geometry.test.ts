import { describe, expect, it } from "vitest";
import { onLevels, testPoint } from "../../src/domain/room-geometry.ts";

describe("testPoint", () => {
  it("takes a tile's centre from its anchor, which is the centre by default", () => {
    expect(
      testPoint("Tile", {
        x: 300,
        y: 200,
        width: 100,
        height: 50,
        rotation: 0,
        texture: { anchorX: 0.5, anchorY: 0.5 },
      }),
    ).toEqual({ x: 300, y: 200 });
  });

  it("moves a tile's centre with its anchor and rotation", () => {
    // Arrange: anchored at its top-left corner, turned a quarter
    const tile = {
      x: 100,
      y: 100,
      width: 100,
      height: 50,
      rotation: 90,
      texture: { anchorX: 0, anchorY: 0 },
    };

    // Act
    const point = testPoint("Tile", tile);

    // Assert: the half-size offset (50, 25) turned by 90 degrees
    expect(point?.x).toBeCloseTo(75);
    expect(point?.y).toBeCloseTo(150);
  });

  it("takes a light's and a sound's position", () => {
    expect(testPoint("AmbientLight", { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
    });
    expect(testPoint("AmbientSound", { x: 5, y: 6 })).toEqual({ x: 5, y: 6 });
  });

  it("takes a wall's midpoint", () => {
    expect(testPoint("Wall", { c: [0, 0, 100, 50] })).toEqual({
      x: 50,
      y: 25,
    });
  });

  it("takes a drawing's centre", () => {
    expect(
      testPoint("Drawing", {
        x: 100,
        y: 100,
        shape: { width: 40, height: 20 },
      }),
    ).toEqual({ x: 120, y: 110 });
  });

  it("gives no point for data it can't read", () => {
    expect(testPoint("Wall", { c: [0, 0] })).toBeUndefined();
    expect(testPoint("AmbientLight", { x: "1", y: 2 })).toBeUndefined();
    expect(testPoint("Drawing", { x: 1, y: 2 })).toBeUndefined();
    expect(testPoint("Tile", null)).toBeUndefined();
  });

  it("reads a tile without anchors or rotation as centred and upright", () => {
    expect(testPoint("Tile", { x: 7, y: 8, width: 10, height: 10 })).toEqual({
      x: 7,
      y: 8,
    });
  });
});

describe("onLevels", () => {
  it("counts a region or placeable without levels as on every level", () => {
    expect(onLevels([], ["a"])).toBe(true);
    expect(onLevels(["a"], [])).toBe(true);
  });

  it("needs a shared level otherwise", () => {
    expect(onLevels(["a", "b"], ["b"])).toBe(true);
    expect(onLevels(["a"], ["b"])).toBe(false);
  });
});
