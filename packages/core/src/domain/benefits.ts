import type { Drink, Trainer } from "./modes.ts";

/**
 * The benefits as Active Effect data, mechanics only (docs/PLAN.md 8.6,
 * M6 part 2): Foundry v14 changes (`type` strings) with dnd5e 6.1.2 keys,
 * and a duration Foundry counts down. Names and descriptions come from the
 * language file. Bigby's Burden and Kiss of the Spider Queen copy what
 * dnd5e's SRD spells Enlarge and Spider Climb do.
 */
export interface EffectChange {
  readonly key: string;
  readonly type: "add" | "upgrade";
  readonly value: string | number;
}

export interface Benefit {
  /** One benefit per slot and character; a new one replaces the old. */
  readonly slot: string;
  readonly kind: "drink" | "training" | "fortify";
  /** The drink, the trainer, or "fortify": the language key's last part. */
  readonly name: string;
  /** The skill, weapon or saves it names, if any. */
  readonly detail?: string;
  readonly duration: {
    readonly value: number;
    readonly units: "hours" | "days";
  };
  readonly changes: readonly EffectChange[];
}

export const TRAINING_SKILLS = ["acr", "ath", "prf", "slt", "ste"] as const;
export type TrainingSkill = (typeof TRAINING_SKILLS)[number];

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];

const A_DAY = { value: 24, units: "hours" } as const;
const A_WEEK = { value: 7, units: "days" } as const;

const change = (
  key: string,
  type: EffectChange["type"],
  value: string | number,
): EffectChange => ({ key, type, value });

const ENLARGED: readonly EffectChange[] = [
  change("system.traits.size", "add", 1),
  change("system.abilities.str.check.roll.mode", "add", 1),
  change("system.abilities.str.save.roll.mode", "add", 1),
  change("system.rolls.damage.mwak.bonus", "add", "1d4"),
  change("system.rolls.damage.rwak.bonus", "add", "1d4"),
];

function drinkChanges(
  drink: Drink,
  facts: { readonly darkvision: number },
): readonly EffectChange[] {
  switch (drink) {
    case "burden":
      return ENLARGED;
    case "spider":
      return [
        change(
          "system.attributes.movement.speeds.climb",
          "upgrade",
          "@attributes.movement.speed",
        ),
      ];
    case "moonlight":
      return [
        change(
          "system.attributes.senses.ranges.darkvision",
          facts.darkvision > 0 ? "add" : "upgrade",
          60,
        ),
      ];
    case "positive":
      return [change("system.traits.dr.value", "add", "necrotic")];
    case "sterner":
      return [];
  }
}

/** A pint, for 24 hours; Moonlight Serenade reads the drinker's darkvision. */
export function drinkBenefit(
  drink: Drink,
  facts: { readonly darkvision: number },
): Benefit {
  return {
    slot: `drink.${drink}`,
    kind: "drink",
    name: drink,
    duration: A_DAY,
    changes: drinkChanges(drink, facts),
  };
}

export interface TrainingPick {
  readonly skill?: TrainingSkill;
  readonly weapon?: string;
}

function trainingChanges(
  trainer: Trainer,
  pick: TrainingPick,
  proficient: boolean,
): readonly EffectChange[] {
  if (trainer === "skills" && pick.skill)
    return [change(`system.skills.${pick.skill}.value`, "upgrade", 1)];
  if (trainer === "weapon" && pick.weapon)
    return [
      change(
        proficient
          ? "system.traits.weaponProf.mastery.value"
          : "system.traits.weaponProf.value",
        "add",
        pick.weapon,
      ),
    ];
  return [];
}

/**
 * The trainer's benefit, for 7 days. Weapon Expert gives the weapon's
 * mastery to a trainee already proficient with it, else proficiency.
 */
export function trainingBenefit(
  trainer: Trainer,
  pick: TrainingPick,
  proficient: boolean,
): Benefit {
  const detail = trainer === "skills" ? pick.skill : pick.weapon;
  return {
    slot: "training",
    kind: "training",
    name: trainer,
    ...(detail && (trainer === "skills" || trainer === "weapon")
      ? { detail }
      : {}),
    duration: A_WEEK,
    changes: trainingChanges(trainer, pick, proficient),
  };
}

/** Fortify Self: advantage on the two saves, for 7 days. */
export function fortifyBenefit(saves: readonly [Ability, Ability]): Benefit {
  return {
    slot: "fortify",
    kind: "fortify",
    name: "fortify",
    detail: saves.join(","),
    duration: A_WEEK,
    changes: saves.map((ability) =>
      change(`system.abilities.${ability}.save.roll.mode`, "add", 1),
    ),
  };
}
