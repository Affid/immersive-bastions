import { describe, expect, it } from "vitest";
import type { RecruitChoice } from "../../src/domain/recruit.ts";
import {
  housedAfter,
  NOTHING_AHEAD,
  recruitsAhead,
  troopsAfter,
} from "../../src/domain/recruit-ahead.ts";

const bear: RecruitChoice = {
  kind: "creature",
  sourceUuid: "Compendium.dnd5e.actors24.Actor.bear",
  name: "Brown Bear",
  size: "lg",
  cr: 1,
};
const wolf: RecruitChoice = { ...bear, name: "Wolf", size: "med", cr: 0.25 };
const lieutenant: RecruitChoice = { kind: "lieutenant" };
const soldiers: RecruitChoice = {
  kind: "soldiers",
  count: 200,
  mounted: false,
};

describe("recruitsAhead", () => {
  it("counts nothing when nothing is ahead", () => {
    expect(recruitsAhead([])).toEqual(NOTHING_AHEAD);
  });

  it("gathers the creatures' sizes, the lieutenants and coming soldiers", () => {
    // Arrange
    const choices = [bear, lieutenant, undefined, wolf, lieutenant, soldiers];

    // Act
    const ahead = recruitsAhead(choices);

    // Assert
    expect(ahead).toEqual({
      sizes: ["lg", "med"],
      lieutenants: 2,
      soldiers: true,
    });
  });

  it("ignores a guild's assignment", () => {
    const ahead = recruitsAhead([{ kind: "guild", guild: "bakers" }]);
    expect(ahead).toEqual(NOTHING_AHEAD);
  });
});

describe("housedAfter", () => {
  it("adds the creatures ahead to those housed now", () => {
    const after = housedAfter(["sm", undefined], recruitsAhead([bear, wolf]));
    expect(after).toEqual(["sm", undefined, "lg", "med"]);
  });
});

describe("troopsAfter", () => {
  it("adds the lieutenants ahead, never past ten", () => {
    const now = { lieutenants: 9, hasArmy: false };
    const after = troopsAfter(now, recruitsAhead([lieutenant, lieutenant]));
    expect(after).toEqual({ lieutenants: 10, hasArmy: false });
  });

  it("counts soldiers ahead as an army", () => {
    const now = { lieutenants: 2, hasArmy: false };
    const after = troopsAfter(now, recruitsAhead([soldiers]));
    expect(after).toEqual({ lieutenants: 2, hasArmy: true });
  });

  it("keeps an army there now", () => {
    const now = { lieutenants: 3, hasArmy: true };
    expect(troopsAfter(now, NOTHING_AHEAD)).toEqual(now);
  });
});
