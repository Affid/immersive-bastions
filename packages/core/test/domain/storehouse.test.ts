import { describe, expect, it } from "vitest";
import {
  storehouseLimits,
  storehouseRaise,
} from "../../src/domain/storehouse.ts";

describe("storehouseLimits", () => {
  it.each([
    [4, undefined],
    [5, { stockMax: 500, profit: 10 }],
    [8, { stockMax: 500, profit: 10 }],
    [9, { stockMax: 2000, profit: 20 }],
    [13, { stockMax: 5000, profit: 50 }],
    [16, { stockMax: 5000, profit: 50 }],
    [17, { stockMax: 5000, profit: 100 }],
    [20, { stockMax: 5000, profit: 100 }],
  ])("gives a level %i owner's Storehouse its limits", (level, limits) => {
    expect(storehouseLimits(level)).toEqual(limits);
  });
});

describe("storehouseRaise", () => {
  it("raises both numbers below the level's", () => {
    expect(storehouseRaise({ stockMax: 500, profit: 10 }, 13)).toEqual({
      stockMax: 5000,
      profit: 50,
    });
  });

  it("never lowers a higher number, so a GM's own stands", () => {
    expect(storehouseRaise({ stockMax: 8000, profit: 10 }, 9)).toEqual({
      profit: 20,
    });
    expect(storehouseRaise({ stockMax: 500, profit: 200 }, 17)).toEqual({
      stockMax: 5000,
    });
    expect(storehouseRaise({ stockMax: 2000, profit: 20 }, 9)).toEqual({});
  });

  it("fills numbers that are missing", () => {
    expect(storehouseRaise({ stockMax: null, profit: null }, 5)).toEqual({
      stockMax: 500,
      profit: 10,
    });
  });

  it("changes nothing below level 5, or at a level it can't read", () => {
    expect(storehouseRaise({ stockMax: null, profit: null }, 4)).toEqual({});
    expect(storehouseRaise({ stockMax: 0, profit: 0 }, Number.NaN)).toEqual({});
  });
});
