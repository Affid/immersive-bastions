import { describe, expect, it } from "vitest";
import { pickSlot, spentLevels } from "../../src/domain/spell-slots.ts";

describe("spentLevels", () => {
  it("lists the levels 1 to 5 with a spent slot, lowest first", () => {
    // Arrange
    const slots = [
      { level: 3, value: 1, max: 3 },
      { level: 1, value: 0, max: 4 },
      { level: 2, value: 3, max: 3 },
      { level: 6, value: 0, max: 1 },
      { level: 4, value: 0, max: 0 },
    ];

    // Act
    const spent = spentLevels(slots);

    // Assert
    expect(spent).toEqual([1, 3]);
  });

  it("ignores broken numbers", () => {
    expect(spentLevels([{ level: 2, value: Number.NaN, max: 3 }])).toEqual([]);
  });
});

describe("pickSlot", () => {
  it("takes the pick when it is spent, else the highest", () => {
    expect(pickSlot([1, 3], 1)).toBe(1);
    expect(pickSlot([1, 3], 2)).toBe(3);
    expect(pickSlot([1, 3], null)).toBe(3);
    expect(pickSlot([], 2)).toBeNull();
  });
});
