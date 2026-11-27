import { describe, expect, it } from "vitest";
import {
  checkLieutenant,
  checkSoldiers,
  readArmy,
  soldierCap,
  upkeepGp,
} from "../../src/domain/war-room.ts";

describe("soldierCap", () => {
  it("musters 100 guards per lieutenant, or 20 mounted", () => {
    expect(soldierCap(2, false)).toBe(200);
    expect(soldierCap(3, true)).toBe(60);
    expect(soldierCap(0, false)).toBe(0);
  });

  it("never counts more than ten lieutenants", () => {
    expect(soldierCap(25, false)).toBe(1000);
  });
});

describe("checkLieutenant", () => {
  it("adds lieutenants up to ten", () => {
    expect(checkLieutenant(2)).toBeUndefined();
    expect(checkLieutenant(9)).toBeUndefined();
    expect(checkLieutenant(10)).toBe("lieutenants");
  });
});

describe("checkSoldiers", () => {
  it("accepts a whole number up to the cap", () => {
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: false,
        count: 200,
        mounted: false,
      }),
    ).toBeUndefined();
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: false,
        count: 1,
        mounted: true,
      }),
    ).toBeUndefined();
  });

  it("refuses without lieutenants, while an army exists, or a bad count", () => {
    expect(
      checkSoldiers({
        lieutenants: 0,
        hasArmy: false,
        count: 10,
        mounted: false,
      }),
    ).toBe("noLieutenants");
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: true,
        count: 10,
        mounted: false,
      }),
    ).toBe("army");
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: false,
        count: 41,
        mounted: true,
      }),
    ).toBe("count");
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: false,
        count: 0,
        mounted: false,
      }),
    ).toBe("count");
    expect(
      checkSoldiers({
        lieutenants: 2,
        hasArmy: false,
        count: 1.5,
        mounted: false,
      }),
    ).toBe("count");
  });
});

describe("upkeepGp", () => {
  it("charges 1 gp a day for each guard and each horse", () => {
    expect(upkeepGp(1, { guards: 100, horses: 0 })).toBe(100);
    expect(upkeepGp(7, { guards: 20, horses: 20 })).toBe(280);
  });

  it("charges nothing for no days or a broken count", () => {
    expect(upkeepGp(0, { guards: 100, horses: 0 })).toBe(0);
    expect(upkeepGp(-3, { guards: 100, horses: 0 })).toBe(0);
    expect(upkeepGp(Number.NaN, { guards: 100, horses: 0 })).toBe(0);
  });
});

describe("readArmy", () => {
  it("reads a stored army", () => {
    expect(readArmy({ actorId: "abc123", guards: 200, horses: 0 })).toEqual({
      actorId: "abc123",
      guards: 200,
      horses: 0,
    });
  });

  it("refuses anything broken or forged", () => {
    expect(readArmy(undefined)).toBeUndefined();
    expect(readArmy({ actorId: "", guards: 1, horses: 0 })).toBeUndefined();
    expect(readArmy({ actorId: "a", guards: -1, horses: 0 })).toBeUndefined();
    expect(readArmy({ actorId: "a", guards: 5000, horses: 0 })).toBeUndefined();
    expect(readArmy({ actorId: "a", guards: 10, horses: 11 })).toBeUndefined();
    expect(readArmy({ actorId: "a", guards: 1.5, horses: 0 })).toBeUndefined();
    expect(readArmy([])).toBeUndefined();
  });
});
