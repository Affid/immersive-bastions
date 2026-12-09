import { describe, expect, it } from "vitest";
import {
  NO_MARKS,
  forgeCharged,
  hasRestBenefit,
  ownerGrant,
  readRestMarks,
  readRite,
  restAtBastion,
  restTempHp,
  tempAfter,
  type OwnerRest,
  type RestRoom,
} from "../../src/domain/rest-benefits.ts";
import {
  NOBLE_RESIDENCE,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";

const room = (
  subtype: string,
  overrides: Partial<RestRoom> = {},
): RestRoom => ({
  id: `${subtype}1`,
  subtype,
  usable: true,
  ...overrides,
});

const rest = (overrides: Partial<OwnerRest> = {}): OwnerRest => ({
  kind: "long",
  atBastion: true,
  rooms: [],
  held: [],
  marks: NO_MARKS,
  inspired: false,
  spent: [],
  slotPick: null,
  ...overrides,
});

describe("ownerGrant, long rests", () => {
  it("gives each usable charm room's charm once, unless held", () => {
    // Arrange
    const rooms = [
      room("arcaneStudy"),
      room("sanctuary"),
      room("sanctuary", { id: "sanctuary2" }),
      room("reliquary", { usable: false }),
      room("observatory"),
      room("workshop"),
    ];

    // Act
    const grant = ownerGrant(rest({ rooms, held: ["observatory"] }));

    // Assert
    expect(grant.charms).toEqual([
      { key: "arcaneStudy", facilityId: "arcaneStudy1" },
      { key: "sanctuary", facilityId: "sanctuary1" },
    ]);
    expect(grant.inspiration).toBe(false);
    expect(grant.slot).toBeNull();
  });

  it("gives nothing away from the bastion, but still clears the marks", () => {
    const grant = ownerGrant(
      rest({
        atBastion: false,
        rooms: [room("sanctum")],
        marks: { workshop: true, sacristy: true },
      }),
    );
    expect(grant.charms).toEqual([]);
    expect(grant.marks).toEqual(NO_MARKS);
  });
});

describe("ownerGrant, the Zhentarim Travel Station's travel pace", () => {
  it("says the pace after a long rest at the bastion with a usable station", () => {
    const grant = ownerGrant(rest({ rooms: [room(ZHENTARIM_STATION)] }));
    expect(grant.pace).toBe(true);
  });

  it("says nothing away, after a short rest, from a shut station or without one", () => {
    const station = [room(ZHENTARIM_STATION)];
    expect(ownerGrant(rest({ rooms: station, atBastion: false })).pace).toBe(
      false,
    );
    expect(ownerGrant(rest({ rooms: station, kind: "short" })).pace).toBe(
      false,
    );
    expect(
      ownerGrant(rest({ rooms: [room(ZHENTARIM_STATION, { usable: false })] }))
        .pace,
    ).toBe(false);
    expect(ownerGrant(rest({ rooms: [room("workshop")] })).pace).toBe(false);
  });
});

describe("ownerGrant, the Noble Residence's Heroic Inspiration", () => {
  const residence = [room(NOBLE_RESIDENCE)];

  it("gives Heroic Inspiration after a long rest at the bastion", () => {
    const grant = ownerGrant(rest({ rooms: residence }));
    expect(grant.noble).toBe(true);
    expect(grant.inspiration).toBe(false);
  });

  it("gives none to an owner inspired already, away, or after a short rest", () => {
    expect(ownerGrant(rest({ rooms: residence, inspired: true })).noble).toBe(
      false,
    );
    expect(ownerGrant(rest({ rooms: residence, atBastion: false })).noble).toBe(
      false,
    );
    expect(ownerGrant(rest({ rooms: residence, kind: "short" })).noble).toBe(
      false,
    );
  });

  it("gives none from a shut residence or while its Recruit runs", () => {
    const shut = [room(NOBLE_RESIDENCE, { usable: false })];
    const lent = [room(NOBLE_RESIDENCE, { recruiting: true })];
    expect(ownerGrant(rest({ rooms: shut })).noble).toBe(false);
    expect(ownerGrant(rest({ rooms: lent })).noble).toBe(false);
    expect(ownerGrant(rest({ rooms: [room("workshop")] })).noble).toBe(false);
  });
});

describe("ownerGrant, short rests", () => {
  const rooms = [room("workshop"), room("sacristy"), room("sanctum")];

  it("gives the Workshop's inspiration and the Sacristy's slot, then marks them", () => {
    const grant = ownerGrant(
      rest({ kind: "short", rooms, spent: [1, 3], slotPick: 1 }),
    );
    expect(grant).toEqual({
      charms: [],
      inspiration: true,
      slot: 1,
      pace: false,
      noble: false,
      marks: { workshop: true, sacristy: true },
    });
  });

  it("gives neither again before a long rest", () => {
    const grant = ownerGrant(
      rest({
        kind: "short",
        rooms,
        spent: [3],
        marks: { workshop: true, sacristy: true },
      }),
    );
    expect(grant.inspiration).toBe(false);
    expect(grant.slot).toBeNull();
    expect(grant.marks).toEqual({ workshop: true, sacristy: true });
  });

  it("keeps a benefit it couldn't give for later", () => {
    const grant = ownerGrant(
      rest({ kind: "short", rooms, inspired: true, spent: [] }),
    );
    expect(grant.inspiration).toBe(false);
    expect(grant.slot).toBeNull();
    expect(grant.marks).toEqual(NO_MARKS);
  });

  it("gives nothing away from the bastion or from shut rooms", () => {
    expect(
      ownerGrant(rest({ kind: "short", rooms, atBastion: false, spent: [2] })),
    ).toEqual({
      charms: [],
      inspiration: false,
      slot: null,
      pace: false,
      noble: false,
      marks: NO_MARKS,
    });
    const shut = [
      room("workshop", { usable: false }),
      room("sacristy", { usable: false }),
    ];
    expect(
      ownerGrant(rest({ kind: "short", rooms: shut, spent: [2] })).slot,
    ).toBeNull();
  });
});

describe("forgeCharged, the Artificer's Forge", () => {
  const forge = [room("artificers-forge")];

  it("keeps the charged items at the bastion with a usable Forge", () => {
    expect(forgeCharged(true, forge, ["wand1"])).toEqual(["wand1"]);
  });

  it("keeps none away, with a shut Forge or with only a Workshop", () => {
    const shut = [room("artificers-forge", { usable: false })];
    expect(forgeCharged(false, forge, ["wand1"])).toEqual([]);
    expect(forgeCharged(true, shut, ["wand1"])).toEqual([]);
    expect(forgeCharged(true, [room("workshop")], ["wand1"])).toEqual([]);
  });
});

describe("restAtBastion", () => {
  const home = { away: false, outOfCommission: false };

  it("follows the box, and presence when there was no dialog", () => {
    expect(restAtBastion(true, home)).toBe(true);
    expect(restAtBastion(false, home)).toBe(false);
    expect(restAtBastion(null, home)).toBe(true);
  });

  it("is never true for an owner away or out of commission", () => {
    expect(restAtBastion(true, { away: true, outOfCommission: false })).toBe(
      false,
    );
    expect(restAtBastion(null, { away: false, outOfCommission: true })).toBe(
      false,
    );
  });
});

describe("restTempHp and tempAfter", () => {
  it("gives the best rite on a long rest; the Demiplane only at the bastion", () => {
    const rites = [
      { kind: "rites", ownerLevel: 17 },
      { kind: "resilience", ownerLevel: 17 },
    ] as const;
    expect(restTempHp("long", true, rites)).toBe(85);
    expect(restTempHp("long", false, rites)).toBe(17);
    expect(restTempHp("short", true, rites)).toBe(0);
    expect(restTempHp("long", true, [])).toBe(0);
    expect(
      restTempHp("long", true, [{ kind: "rites", ownerLevel: Number.NaN }]),
    ).toBe(0);
  });

  it("replaces temp HP only with a higher amount", () => {
    expect(tempAfter(0, 17)).toBe(17);
    expect(tempAfter(20, 17)).toBeNull();
    expect(tempAfter(5, 0)).toBeNull();
  });
});

describe("hasRestBenefit and readRestMarks", () => {
  it("knows which rooms give something on a rest", () => {
    expect(hasRestBenefit(["pub", "workshop"])).toBe(true);
    expect(hasRestBenefit(["demiplane"])).toBe(true);
    expect(hasRestBenefit(["observatory"])).toBe(true);
    expect(hasRestBenefit(["pub", "library"])).toBe(false);
    expect(hasRestBenefit([ZHENTARIM_STATION])).toBe(true);
    expect(hasRestBenefit([NOBLE_RESIDENCE])).toBe(true);
  });

  it("reads marks as booleans only", () => {
    expect(readRestMarks({ workshop: true, sacristy: "yes" })).toEqual({
      workshop: true,
      sacristy: false,
    });
    expect(readRestMarks(undefined)).toEqual(NO_MARKS);
  });
});

describe("readRite", () => {
  it("reads a Sanctum's or Demiplane's rite on an effect", () => {
    const rite = {
      kind: "rites",
      ownerUuid: "Actor.owner1",
      facilityId: "f1",
    };
    expect(readRite(rite)).toEqual(rite);
    expect(readRite({ ...rite, kind: "resilience" })?.kind).toBe("resilience");
  });

  it("refuses anything else", () => {
    const rite = { kind: "rites", ownerUuid: "Actor.owner1", facilityId: "f1" };
    expect(readRite({ ...rite, kind: "boon" })).toBeUndefined();
    expect(readRite({ ...rite, ownerUuid: "Item.x" })).toBeUndefined();
    expect(readRite({ ...rite, facilityId: "a b" })).toBeUndefined();
    expect(readRite(undefined)).toBeUndefined();
  });
});
