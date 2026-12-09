import { describe, expect, it } from "vitest";
import {
  choosesRecruit,
  readRecruitChoice,
  recruitCosts,
} from "../../src/domain/recruit.ts";

const bear = {
  kind: "creature",
  sourceUuid: "Compendium.dnd5e.actors24.Actor.mmBrownBear00000",
  name: "Brown Bear",
  size: "lg",
  cr: 1,
};

describe("readRecruitChoice", () => {
  it("reads a creature, a lieutenant and soldiers", () => {
    expect(readRecruitChoice(bear)).toEqual(bear);
    expect(readRecruitChoice({ kind: "lieutenant" })).toEqual({
      kind: "lieutenant",
    });
    expect(
      readRecruitChoice({ kind: "soldiers", count: 200, mounted: false }),
    ).toEqual({
      kind: "soldiers",
      count: 200,
      mounted: false,
    });
  });

  it("keeps only the fields it knows", () => {
    expect(readRecruitChoice({ kind: "lieutenant", extra: 1 })).toEqual({
      kind: "lieutenant",
    });
  });

  it("refuses a creature with a broken field", () => {
    expect(
      readRecruitChoice({ ...bear, sourceUuid: "javascript:alert(1)" }),
    ).toBeUndefined();
    expect(
      readRecruitChoice({ ...bear, sourceUuid: "Actor.abc" }),
    ).toBeUndefined();
    expect(readRecruitChoice({ ...bear, name: "" })).toBeUndefined();
    expect(
      readRecruitChoice({ ...bear, name: "x".repeat(201) }),
    ).toBeUndefined();
    // Each room's own limits are checked against the creature's source.
    expect(readRecruitChoice({ ...bear, size: "colossal" })).toBeUndefined();
    expect(readRecruitChoice({ ...bear, cr: 31 })).toBeUndefined();
    expect(readRecruitChoice({ ...bear, cr: -1 })).toBeUndefined();
    expect(readRecruitChoice({ ...bear, cr: "1" })).toBeUndefined();
  });

  it("refuses soldiers with a broken count", () => {
    expect(
      readRecruitChoice({ kind: "soldiers", count: 0, mounted: false }),
    ).toBeUndefined();
    expect(
      readRecruitChoice({ kind: "soldiers", count: 1001, mounted: false }),
    ).toBeUndefined();
    expect(
      readRecruitChoice({ kind: "soldiers", count: 10, mounted: "yes" }),
    ).toBeUndefined();
  });

  it("reads a guild assignment", () => {
    expect(readRecruitChoice({ kind: "guild", guild: "brewers" })).toEqual({
      kind: "guild",
      guild: "brewers",
    });
    expect(
      readRecruitChoice({ kind: "guild", guild: "thieves", days: 99 }),
    ).toEqual({ kind: "guild", guild: "thieves" });
  });

  it("refuses a guild assignment with no known guild", () => {
    expect(readRecruitChoice({ kind: "guild" })).toBeUndefined();
    expect(
      readRecruitChoice({ kind: "guild", guild: "pirates" }),
    ).toBeUndefined();
    expect(readRecruitChoice({ kind: "guild", guild: 1 })).toBeUndefined();
  });

  it("refuses anything else", () => {
    expect(readRecruitChoice(undefined)).toBeUndefined();
    expect(readRecruitChoice("lieutenant")).toBeUndefined();
    expect(readRecruitChoice({ kind: "dragon" })).toBeUndefined();
    expect(readRecruitChoice([])).toBeUndefined();
  });
});

describe("choosesRecruit", () => {
  it("is true for a Menagerie's and a War Room's recruit only", () => {
    expect(choosesRecruit("menagerie", "recruit")).toBe(true);
    expect(choosesRecruit("warRoom", "recruit")).toBe(true);
    expect(choosesRecruit("barrack", "recruit")).toBe(false);
    expect(choosesRecruit("guildhall", "recruit")).toBe(false);
    expect(choosesRecruit("menagerie", "trade")).toBe(false);
  });

  it("is true for the Construct Forge's recruit too", () => {
    expect(choosesRecruit("construct-forge", "recruit")).toBe(true);
  });
});

describe("recruitCosts", () => {
  const sword = {
    kind: "creature",
    sourceUuid: "Compendium.dnd5e.actors24.Actor.mmAnimatedFlying",
    name: "Animated Flying Sword",
    size: "sm",
    cr: 0.25,
  } as const;

  it("prices a Menagerie creature by challenge rating, for a bastion turn", () => {
    expect(recruitCosts("menagerie", { ...bear, kind: "creature" }, 7)).toEqual(
      { days: 7, gold: 1000 },
    );
  });

  it("makes a Grove creature free", () => {
    expect(
      recruitCosts("emerald-enclave-grove", { ...bear, kind: "creature" }, 7),
    ).toEqual({ days: 7, gold: 0 });
  });

  it("gives a construct its own days and cost", () => {
    expect(recruitCosts("construct-forge", sword, 7)).toEqual({
      days: 7,
      gold: 250,
    });
    expect(
      recruitCosts(
        "construct-forge",
        {
          ...sword,
          sourceUuid: "Compendium.dnd5e.actors24.Actor.mmShieldGuardian",
        },
        7,
      ),
    ).toEqual({ days: 63, gold: 25000 });
  });

  it("makes a construct off the list free, as the GM's client refuses it", () => {
    expect(
      recruitCosts("construct-forge", { ...bear, kind: "creature" }, 7),
    ).toEqual({ days: 7, gold: 0 });
  });

  it("makes troops free, for a bastion turn", () => {
    expect(recruitCosts("warRoom", { kind: "lieutenant" }, 7)).toEqual({
      days: 7,
      gold: 0,
    });
  });
});
