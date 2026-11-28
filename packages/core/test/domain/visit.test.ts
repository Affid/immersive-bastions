import { describe, expect, it } from "vitest";
import {
  checkCircleSpell,
  CIRCLE_ROLL,
  circleCasterCame,
  componentChargeGp,
  componentCostGp,
  passVisitDays,
  readVisits,
  spellLevelCap,
  TELEPORTATION_CIRCLE,
  VISIT_DAYS,
} from "../../src/domain/visit.ts";

const roomA = "circleRoom000001";
const roomB = "circleRoom000002";

describe("the circle's numbers", () => {
  it("names the facility, the visit's length and the roll", () => {
    expect(TELEPORTATION_CIRCLE).toBe("teleportationCircle");
    expect(VISIT_DAYS).toBe(14);
    expect(CIRCLE_ROLL).toBe("1d2");
  });
});

describe("readVisits", () => {
  it("reads visits by room", () => {
    expect(
      readVisits({ [roomA]: { daysLeft: 14 }, [roomB]: { daysLeft: 1 } }),
    ).toEqual({ [roomA]: { daysLeft: 14 }, [roomB]: { daysLeft: 1 } });
  });

  it("keeps only the days left", () => {
    expect(readVisits({ [roomA]: { daysLeft: 3, spell: "wish" } })).toEqual({
      [roomA]: { daysLeft: 3 },
    });
  });

  it("drops a visit with broken days", () => {
    const bad: readonly unknown[] = [
      0,
      15,
      -1,
      1.5,
      "3",
      Number.NaN,
      undefined,
    ];
    for (const daysLeft of bad)
      expect(readVisits({ [roomA]: { daysLeft } })).toEqual({});
    expect(readVisits({ [roomA]: 3, [roomB]: null })).toEqual({});
  });

  it("drops a visit whose key isn't a Foundry id", () => {
    const raw: unknown = JSON.parse(
      `{"__proto__":{"daysLeft":3},"short":{"daysLeft":3},` +
        `"circleRoom00000-":{"daysLeft":3},"circleRoom0000001":{"daysLeft":3}}`,
    );
    expect(readVisits(raw)).toEqual({});
  });

  it("reads at most sixteen visits, the first ones", () => {
    const raw = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [
        `room${String(i).padStart(12, "0")}`,
        { daysLeft: 5 },
      ]),
    );
    const keys = Object.keys(readVisits(raw));
    expect(keys).toHaveLength(16);
    expect(keys[0]).toBe("room000000000000");
    expect(keys).not.toContain("room000000000016");
  });

  it("reads anything but a plain object as no visits", () => {
    expect(readVisits(undefined)).toEqual({});
    expect(readVisits(null)).toEqual({});
    expect(readVisits("visits")).toEqual({});
    expect(readVisits([{ daysLeft: 3 }])).toEqual({});
  });
});

describe("passVisitDays", () => {
  const visits = Object.freeze({
    [roomA]: Object.freeze({ daysLeft: 14 }),
    [roomB]: Object.freeze({ daysLeft: 2 }),
  });

  it("takes the days off and ends visits at none left", () => {
    expect(passVisitDays(visits, 2)).toEqual({
      kept: { [roomA]: { daysLeft: 12 } },
      ended: [roomB],
    });
    expect(passVisitDays(visits, 3)).toEqual({
      kept: { [roomA]: { daysLeft: 11 } },
      ended: [roomB],
    });
    expect(passVisitDays(visits, 30)).toEqual({
      kept: {},
      ended: [roomA, roomB],
    });
  });

  it("counts whole days only, as upkeep does", () => {
    expect(passVisitDays(visits, 1.5)).toEqual({
      kept: { [roomA]: { daysLeft: 13 }, [roomB]: { daysLeft: 1 } },
      ended: [],
    });
    expect(passVisitDays(visits, 0.5)).toEqual({ kept: visits, ended: [] });
  });

  it("changes nothing for no days or broken days", () => {
    for (const days of [0, -3, Number.NaN, Number.POSITIVE_INFINITY])
      expect(passVisitDays(visits, days)).toEqual({ kept: visits, ended: [] });
  });

  it("has nothing to do without visits", () => {
    expect(passVisitDays({}, 7)).toEqual({ kept: {}, ended: [] });
  });
});

describe("circleCasterCame", () => {
  it("brings a caster on an even roll only", () => {
    expect(circleCasterCame(2)).toBe(true);
    expect(circleCasterCame(1)).toBe(false);
    expect(circleCasterCame(1.5)).toBe(false);
    expect(circleCasterCame(Number.NaN)).toBe(false);
  });
});

describe("spellLevelCap", () => {
  it("allows level 4, or 8 from owner level 17", () => {
    expect(spellLevelCap(1)).toBe(4);
    expect(spellLevelCap(16)).toBe(4);
    expect(spellLevelCap(17)).toBe(8);
    expect(spellLevelCap(20)).toBe(8);
    expect(spellLevelCap(Number.NaN)).toBe(4);
  });
});

describe("componentCostGp", () => {
  it("takes the stored cost when there is one", () => {
    expect(
      componentCostGp({ value: "a lens", consumed: false, cost: 300 }),
    ).toBe(300);
  });

  it("reads the first gold amount in the text otherwise", () => {
    expect(componentCostGp({ value: "an opal worth 300+ GP", cost: 0 })).toBe(
      300,
    );
    expect(
      componentCostGp({ value: "a silver mirror worth at least 1,000 GP" }),
    ).toBe(1000);
    expect(
      componentCostGp({
        value: "a jade idol worth 25,000+ gp, which the spell uses up",
        cost: -5,
      }),
    ).toBe(25000);
    expect(
      componentCostGp({
        value: "3 feathers and a gem worth 100 GP, then 50 gp of ink",
        cost: Number.NaN,
      }),
    ).toBe(100);
    expect(componentCostGp({ value: "a ring worth 1500gp", cost: "9" })).toBe(
      1500,
    );
  });

  it("is nothing without a gold amount", () => {
    expect(componentCostGp({ value: "a feather and some salt", cost: 0 })).toBe(
      0,
    );
    expect(componentCostGp({ value: "worth 1,0000 gp" })).toBe(0);
    expect(componentCostGp({ value: "two gpx" })).toBe(0);
  });

  it("rounds to the copper and caps the cost", () => {
    expect(componentCostGp({ cost: 12.345 })).toBe(12.35);
    expect(componentCostGp({ value: "a pearl worth 0.5 gp" })).toBe(0.5);
    expect(componentCostGp({ cost: 5_000_000 })).toBe(1_000_000);
    expect(componentCostGp({ value: "a crown worth 9,999,999 gp" })).toBe(
      1_000_000,
    );
  });

  it("never throws on odd input", () => {
    const odd: readonly unknown[] = [
      undefined,
      null,
      "300 gp",
      42,
      [],
      { value: 42 },
      { cost: Number.POSITIVE_INFINITY },
      { value: `1${" ".repeat(100_000)}x` },
    ];
    for (const materials of odd) expect(componentCostGp(materials)).toBe(0);
  });
});

describe("componentChargeGp", () => {
  it("charges the components in whole gold, rounded up, as the ledger keeps them", () => {
    expect(componentChargeGp({ cost: 300 })).toBe(300);
    expect(componentChargeGp({ value: "a pearl worth 0.5 gp" })).toBe(1);
    expect(componentChargeGp({ cost: 12.01 })).toBe(13);
    expect(componentChargeGp({ value: "a feather" })).toBe(0);
    expect(componentChargeGp(null)).toBe(0);
  });
});

describe("checkCircleSpell", () => {
  it("allows a listed spell within the level cap, cantrips too", () => {
    expect(checkCircleSpell({ type: "spell", level: 4 }, 10, true)).toBe(
      undefined,
    );
    expect(checkCircleSpell({ type: "spell", level: 0 }, 9, true)).toBe(
      undefined,
    );
    expect(checkCircleSpell({ type: "spell", level: 8 }, 17, true)).toBe(
      undefined,
    );
  });

  it("refuses an item that isn't a spell", () => {
    expect(checkCircleSpell({ type: "feat", level: 1 }, 10, true)).toBe(
      "not-spell",
    );
    expect(checkCircleSpell({ type: "weapon", level: 9 }, 10, false)).toBe(
      "not-spell",
    );
  });

  it("refuses a spell above the cap or with a broken level", () => {
    expect(checkCircleSpell({ type: "spell", level: 5 }, 16, true)).toBe(
      "level",
    );
    expect(checkCircleSpell({ type: "spell", level: 9 }, 20, false)).toBe(
      "level",
    );
    for (const level of ["3", Number.NaN, -1, 1.5, undefined])
      expect(checkCircleSpell({ type: "spell", level }, 10, true)).toBe(
        "level",
      );
  });

  it("refuses a spell off the Wizard list, if the world has one", () => {
    expect(checkCircleSpell({ type: "spell", level: 3 }, 10, false)).toBe(
      "list",
    );
    expect(checkCircleSpell({ type: "spell", level: 3 }, 10, undefined)).toBe(
      undefined,
    );
  });
});
