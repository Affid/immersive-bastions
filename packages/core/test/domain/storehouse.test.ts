import { describe, expect, it } from "vitest";
import { KUNDARAK_VAULT } from "../../src/domain/khorvaire-rooms.ts";
import {
  STOREHOUSE,
  storehouseLimits,
  storehouseRaise,
  tradeLimited,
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

describe("the Kundarak Vault's limits", () => {
  it.each([
    [8, undefined],
    [9, { stockMax: 2000, profit: 20 }],
    [12, { stockMax: 2000, profit: 20 }],
    [13, { stockMax: 5000, profit: 50 }],
    [16, { stockMax: 5000, profit: 50 }],
    [17, { stockMax: 5000, profit: 100 }],
    [20, { stockMax: 5000, profit: 100 }],
  ])("gives a level %i owner's Vault its limits", (level, limits) => {
    expect(storehouseLimits(level, KUNDARAK_VAULT)).toEqual(limits);
  });

  it("raises the numbers dnd5e's item comes with, from level 13", () => {
    const item = { stockMax: 2000, profit: 20 };
    expect(storehouseRaise(item, 9, KUNDARAK_VAULT)).toEqual({});
    expect(storehouseRaise(item, 13, KUNDARAK_VAULT)).toEqual({
      stockMax: 5000,
      profit: 50,
    });
    expect(storehouseRaise(item, 17, KUNDARAK_VAULT)).toEqual({
      stockMax: 5000,
      profit: 100,
    });
  });

  it("changes nothing below the Vault's level 9", () => {
    const empty = { stockMax: null, profit: null };
    expect(storehouseRaise(empty, 5, KUNDARAK_VAULT)).toEqual({});
  });
});

describe("tradeLimited", () => {
  it("names the rooms whose limits follow their owner's level", () => {
    expect(tradeLimited(STOREHOUSE)).toBe(true);
    expect(tradeLimited(KUNDARAK_VAULT)).toBe(true);
    expect(tradeLimited("workshop")).toBe(false);
    expect(tradeLimited("constructor")).toBe(false);
  });

  it("gives a room with no table no limits", () => {
    expect(storehouseLimits(20, "workshop")).toBeUndefined();
    expect(storehouseRaise({ stockMax: 0, profit: 0 }, 20, "pub")).toEqual({});
  });
});
