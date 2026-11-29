import { describe, expect, it } from "vitest";
import {
  drinkBenefit,
  fortifyBenefit,
  trainingBenefit,
} from "../../src/domain/benefits.ts";

describe("drinkBenefit", () => {
  it("makes Bigby's Burden grow the drinker as Enlarge does, for 24 hours", () => {
    // Act
    const benefit = drinkBenefit("burden", { darkvision: 0 });

    // Assert
    expect(benefit.slot).toBe("drink.burden");
    expect(benefit.duration).toEqual({ value: 24, units: "hours" });
    expect(benefit.changes).toEqual([
      { key: "system.traits.size", type: "add", value: 1 },
      { key: "system.abilities.str.check.roll.mode", type: "add", value: 1 },
      { key: "system.abilities.str.save.roll.mode", type: "add", value: 1 },
      { key: "system.rolls.damage.mwak.bonus", type: "add", value: "1d4" },
      { key: "system.rolls.damage.rwak.bonus", type: "add", value: "1d4" },
    ]);
  });

  it("gives darkvision 60, or 60 more to a drinker who has some", () => {
    expect(drinkBenefit("moonlight", { darkvision: 0 }).changes).toEqual([
      {
        key: "system.attributes.senses.ranges.darkvision",
        type: "upgrade",
        value: 60,
      },
    ]);
    expect(drinkBenefit("moonlight", { darkvision: 30 }).changes).toEqual([
      {
        key: "system.attributes.senses.ranges.darkvision",
        type: "add",
        value: 60,
      },
    ]);
  });

  it("climbs at walking speed, resists necrotic, and describes Sterner Stuff", () => {
    expect(drinkBenefit("spider", { darkvision: 0 }).changes).toEqual([
      {
        key: "system.attributes.movement.speeds.climb",
        type: "upgrade",
        value: "@attributes.movement.speed",
      },
    ]);
    expect(drinkBenefit("positive", { darkvision: 0 }).changes).toEqual([
      { key: "system.traits.dr.value", type: "add", value: "necrotic" },
    ]);
    expect(drinkBenefit("sterner", { darkvision: 0 }).changes).toEqual([]);
  });
});

describe("trainingBenefit", () => {
  it("gives Skills Expert's skill proficiency for 7 days", () => {
    // Act
    const benefit = trainingBenefit("skills", { skill: "ste" }, false);

    // Assert
    expect(benefit.slot).toBe("training");
    expect(benefit.duration).toEqual({ value: 7, units: "days" });
    expect(benefit.changes).toEqual([
      { key: "system.skills.ste.value", type: "upgrade", value: 1 },
    ]);
    expect(benefit.detail).toBe("ste");
  });

  it("gives Weapon Expert's proficiency, or the mastery when already proficient", () => {
    expect(
      trainingBenefit("weapon", { weapon: "longsword" }, false).changes,
    ).toEqual([
      {
        key: "system.traits.weaponProf.value",
        type: "add",
        value: "longsword",
      },
    ]);
    expect(
      trainingBenefit("weapon", { weapon: "longsword" }, true).changes,
    ).toEqual([
      {
        key: "system.traits.weaponProf.mastery.value",
        type: "add",
        value: "longsword",
      },
    ]);
  });

  it("describes Battle and Unarmed Combat Expert without changes", () => {
    expect(trainingBenefit("battle", {}, false).changes).toEqual([]);
    expect(trainingBenefit("unarmed", {}, false).changes).toEqual([]);
  });
});

describe("fortifyBenefit", () => {
  it("gives advantage on the two saves for 7 days", () => {
    // Act
    const benefit = fortifyBenefit(["con", "wis"]);

    // Assert
    expect(benefit.slot).toBe("fortify");
    expect(benefit.duration).toEqual({ value: 7, units: "days" });
    expect(benefit.changes).toEqual([
      { key: "system.abilities.con.save.roll.mode", type: "add", value: 1 },
      { key: "system.abilities.wis.save.roll.mode", type: "add", value: 1 },
    ]);
  });
});
