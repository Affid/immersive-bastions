import { describe, expect, it } from "vitest";
import {
  CHARM_KEYS,
  CHARM_SPECS,
  charmExpiry,
  facilityCharmOf,
  isExpired,
  isSpent,
  readRestItemFlag,
} from "../../src/domain/charms.ts";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";

describe("charm specs", () => {
  it("covers the five facility charms and the three gifts", () => {
    expect(CHARM_KEYS).toEqual([
      "arcaneStudy",
      "sanctuary",
      "reliquary",
      "sanctum",
      "observatory",
      "darkvision",
      "heroism",
      "vitality",
    ]);
  });

  it("casts dnd5e's spells, without Material components where the room says", () => {
    expect(CHARM_SPECS.arcaneStudy).toEqual({
      kind: "cast",
      spellId: "phbsplIdentify00",
      uses: 1,
      noMaterial: true,
      days: 7,
    });
    expect(CHARM_SPECS.reliquary).toMatchObject({ noMaterial: true });
    expect(CHARM_SPECS.sanctum).toMatchObject({ noMaterial: false, uses: 1 });
    expect(CHARM_SPECS.darkvision).toEqual({
      kind: "cast",
      spellId: "phbsplDarkvision",
      uses: 3,
      noMaterial: false,
      days: null,
    });
    expect(CHARM_SPECS.heroism).toEqual({
      kind: "potion",
      potionId: "dmgPotionOfHeroi",
      uses: 1,
    });
  });

  it("maps a facility subtype to its charm", () => {
    expect(facilityCharmOf("sanctuary")).toBe("sanctuary");
    expect(facilityCharmOf("workshop")).toBeUndefined();
    expect(facilityCharmOf("darkvision")).toBeUndefined();
  });
});

describe("charmExpiry and isExpired", () => {
  it("gives facility charms 7 days and gifts none", () => {
    expect(charmExpiry("sanctum", 100)).toBe(100 + 7 * SECONDS_PER_DAY);
    expect(charmExpiry("heroism", 100)).toBeNull();
  });

  it("expires a charm at its time, never a die", () => {
    const charm = {
      kind: "charm",
      key: "sanctum",
      facilityId: "f1",
      expiresAt: 500,
    } as const;
    expect(isExpired(charm, 499)).toBe(false);
    expect(isExpired(charm, 500)).toBe(true);
    expect(isExpired({ ...charm, expiresAt: null }, 1e12)).toBe(false);
    expect(isExpired({ kind: "theaterDie", faces: 6 }, 1e12)).toBe(false);
  });
});

describe("isSpent", () => {
  it("is spent once every use is spent, never without a limit", () => {
    expect(isSpent({ max: "1", spent: 1 })).toBe(true);
    expect(isSpent({ max: 3, spent: 2 })).toBe(false);
    expect(isSpent({ max: "", spent: 5 })).toBe(false);
    expect(isSpent({ max: null, spent: 5 })).toBe(false);
    expect(isSpent(undefined)).toBe(false);
  });
});

describe("readRestItemFlag", () => {
  it("reads a charm's and a die's flags", () => {
    expect(
      readRestItemFlag({
        kind: "charm",
        key: "observatory",
        facilityId: "f1",
        expiresAt: 10,
      }),
    ).toEqual({
      kind: "charm",
      key: "observatory",
      facilityId: "f1",
      expiresAt: 10,
    });
    expect(
      readRestItemFlag({
        kind: "charm",
        key: "heroism",
        facilityId: null,
        expiresAt: null,
      }),
    ).toMatchObject({ key: "heroism" });
    expect(readRestItemFlag({ kind: "theaterDie", faces: 8 })).toEqual({
      kind: "theaterDie",
      faces: 8,
    });
  });

  it("refuses anything else", () => {
    expect(readRestItemFlag({ kind: "theaterDie", faces: 7 })).toBeUndefined();
    expect(
      readRestItemFlag({ kind: "charm", key: "x", facilityId: null }),
    ).toBeUndefined();
    expect(
      readRestItemFlag({
        kind: "charm",
        key: "sanctum",
        facilityId: "a b",
        expiresAt: 1,
      }),
    ).toBeUndefined();
    expect(
      readRestItemFlag({
        kind: "charm",
        key: "sanctum",
        facilityId: "f1",
        expiresAt: Number.POSITIVE_INFINITY,
      }),
    ).toBeUndefined();
    expect(readRestItemFlag(null)).toBeUndefined();
  });
});
