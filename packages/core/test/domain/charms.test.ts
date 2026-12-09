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
import {
  MANIFEST_CHARMS,
  MUSEUM_CHARMS,
} from "../../src/domain/khorvaire-charms.ts";
import { SECONDS_PER_DAY } from "../../src/domain/time.ts";

describe("charm specs", () => {
  it("covers the facility charms, the gifts, the planes and the origins", () => {
    expect(CHARM_KEYS.slice(0, 8)).toEqual([
      "arcaneStudy",
      "sanctuary",
      "reliquary",
      "sanctum",
      "observatory",
      "darkvision",
      "heroism",
      "vitality",
    ]);
    expect(CHARM_KEYS.slice(8)).toEqual([...MANIFEST_CHARMS, ...MUSEUM_CHARMS]);
    expect(Object.keys(CHARM_SPECS)).toEqual([...CHARM_KEYS]);
  });

  it("casts dnd5e's spells, without Material components where the room says", () => {
    expect(CHARM_SPECS.arcaneStudy).toEqual({
      kind: "cast",
      spellId: "phbsplIdentify00",
      uses: 1,
      free: ["material"],
      days: 7,
    });
    expect(CHARM_SPECS.reliquary).toMatchObject({ free: ["material"] });
    expect(CHARM_SPECS.sanctum).toMatchObject({ free: [], uses: 1 });
    expect(CHARM_SPECS.darkvision).toEqual({
      kind: "cast",
      spellId: "phbsplDarkvision",
      uses: 3,
      free: [],
      days: null,
    });
    expect(CHARM_SPECS.heroism).toEqual({
      kind: "potion",
      potionId: "dmgPotionOfHeroi",
      uses: 1,
    });
  });

  it("gives the Manifest Charms their use alone, Syrania's a timed fly speed", () => {
    // Assert: description only, until used
    expect(CHARM_SPECS.manifestFernia).toEqual({
      kind: "note",
      activation: "special",
      days: null,
    });
    expect(
      MANIFEST_CHARMS.filter((key) => CHARM_SPECS[key].kind === "note"),
    ).toHaveLength(10);
    expect(CHARM_SPECS.manifestSyrania).toEqual({
      kind: "timed",
      activation: "bonus",
      duration: { value: 1, units: "minutes" },
      changes: [
        {
          key: "system.attributes.movement.speeds.fly",
          type: "upgrade",
          value: "@attributes.movement.speed",
        },
      ],
      days: null,
    });
  });

  it("gives the Museum charms a language or darkvision while held, and their use", () => {
    // Assert: casts at level 4 with no components
    expect(CHARM_SPECS.museumArgonnessen).toEqual({
      kind: "cast",
      spellId: "phbsplDragonsBre",
      uses: 1,
      free: ["vocal", "somatic", "material"],
      level: 4,
      days: 7,
      held: [
        {
          key: "system.traits.languages.value",
          type: "add",
          value: "draconic",
        },
      ],
    });
    expect(CHARM_SPECS.museumAshtakala).toMatchObject({
      kind: "cast",
      spellId: "phbsplRayofSickn",
      level: 4,
      held: [{ value: "abyssal" }, { value: "infernal" }],
    });
    // Staggering Smite isn't in dnd5e's SRD: description only
    expect(CHARM_SPECS.museumDhakaan).toEqual({
      kind: "note",
      activation: "bonus",
      days: 7,
      held: [
        { key: "system.traits.languages.value", type: "add", value: "goblin" },
      ],
    });
    expect(CHARM_SPECS.museumKhyber).toEqual({
      kind: "timed",
      activation: "special",
      duration: { value: 1, units: "minutes" },
      changes: [
        {
          key: "system.attributes.senses.ranges.truesight",
          type: "upgrade",
          value: 60,
        },
      ],
      days: 7,
      held: [
        {
          key: "system.attributes.senses.ranges.darkvision",
          type: "upgrade",
          value: 120,
        },
      ],
    });
    expect(CHARM_SPECS.museumXendrik).toMatchObject({
      kind: "timed",
      activation: "bonus",
      duration: { value: 1, units: "hours" },
      changes: [
        { key: "system.abilities.str.value", type: "upgrade", value: 25 },
      ],
      held: [{ value: "giant" }],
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

  it("ends a Museum charm after 7 days and a Manifest Charm only when used", () => {
    expect(charmExpiry("museumKhyber", 100)).toBe(100 + 7 * SECONDS_PER_DAY);
    expect(charmExpiry("museumDhakaan", 100)).toBe(100 + 7 * SECONDS_PER_DAY);
    expect(charmExpiry("manifestSyrania", 100)).toBeNull();
    expect(charmExpiry("manifestDaanvi", 100)).toBeNull();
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
    expect(
      readRestItemFlag({
        kind: "charm",
        key: "museumXendrik",
        facilityId: "m1",
        expiresAt: 20,
      }),
    ).toMatchObject({ key: "museumXendrik" });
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
