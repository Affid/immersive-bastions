import { describe, expect, it } from "vitest";
import { MUSEUM } from "../../src/domain/khorvaire-rooms.ts";
import {
  canSaveOrigins,
  isMuseumOrigin,
  isStudied,
  originSlots,
  readOrigins,
  readStudy,
  studyFor,
  STUDY_DAYS,
  type Study,
} from "../../src/domain/museum.ts";
import { hasRestBenefit } from "../../src/domain/rest-rooms.ts";

const study: Study = {
  facilityId: "museum1",
  origin: "khyber",
  days: 2,
  startedAt: 100,
};

describe("the Museum's treasures", () => {
  it("has one treasure, two when Vast", () => {
    expect(originSlots("roomy")).toBe(1);
    expect(originSlots("vast")).toBe(2);
  });

  it("knows the five origins", () => {
    expect(isMuseumOrigin("xendrik")).toBe(true);
    expect(isMuseumOrigin("fernia")).toBe(false);
    expect(isMuseumOrigin(3)).toBe(false);
  });

  it("reads different known origins, as many as the room holds", () => {
    // Act / Assert
    expect(readOrigins(["khyber", "dhakaan"], "roomy")).toEqual(["khyber"]);
    expect(readOrigins(["khyber", "khyber", "x", "dhakaan"], "vast")).toEqual([
      "khyber",
      "dhakaan",
    ]);
    expect(readOrigins("khyber", "vast")).toEqual([]);
  });

  it("lets the owner fill free places only, keeping the picked; a GM any time", () => {
    // Act / Assert
    expect(canSaveOrigins([], ["khyber"], "roomy", false)).toBe(true);
    expect(canSaveOrigins(["khyber"], ["dhakaan"], "roomy", false)).toBe(false);
    expect(canSaveOrigins(["khyber"], ["dhakaan"], "roomy", true)).toBe(true);
    expect(
      canSaveOrigins(["khyber"], ["khyber", "dhakaan"], "vast", false),
    ).toBe(true);
    expect(
      canSaveOrigins(["khyber"], ["dhakaan", "xendrik"], "vast", false),
    ).toBe(false);
  });

  it("refuses no origin, too many, or the same one twice", () => {
    expect(canSaveOrigins([], [], "vast", true)).toBe(false);
    expect(canSaveOrigins([], ["khyber", "dhakaan"], "roomy", true)).toBe(
      false,
    );
    expect(canSaveOrigins([], ["khyber", "khyber"], "vast", true)).toBe(false);
  });
});

describe("a study of a treasure", () => {
  it("reads a study, studied at 7 days", () => {
    // Act
    const read = readStudy({ ...study, days: STUDY_DAYS });

    // Assert
    expect(readStudy(study)).toEqual(study);
    expect(read && isStudied(read)).toBe(true);
    expect(isStudied(study)).toBe(false);
  });

  it("refuses what doesn't read", () => {
    expect(readStudy(null)).toBeUndefined();
    expect(readStudy({ ...study, facilityId: "a.b" })).toBeUndefined();
    expect(readStudy({ ...study, origin: "fernia" })).toBeUndefined();
    expect(readStudy({ ...study, days: 8 })).toBeUndefined();
    expect(readStudy({ ...study, days: -1 })).toBeUndefined();
    expect(readStudy({ ...study, days: 1.5 })).toBeUndefined();
    expect(readStudy({ ...study, startedAt: "now" })).toBeUndefined();
  });

  it("adds an advance's whole days, up to 7", () => {
    expect(studyFor(study, 3).days).toBe(5);
    expect(studyFor(study, 2.9).days).toBe(4);
    expect(studyFor(study, 30).days).toBe(STUDY_DAYS);
    expect(studyFor(study, 0)).toBe(study);
    expect(studyFor(study, Number.NaN)).toBe(study);
  });

  it("gives something on a rest at the bastion", () => {
    expect(hasRestBenefit([MUSEUM])).toBe(true);
  });
});
