import {
  AMETHYST_DEN,
  HARPER_HIDEOUT,
  ZHENTARIM_STATION,
} from "./faerun-rooms.ts";
import { DRAGONMARK_OUTPOST } from "./khorvaire-rooms.ts";
import type { Drink } from "./modes.ts";
import { HARPER, type Ability, type TrainingSkill } from "./skills.ts";
import type { Coach } from "./trainings.ts";

/**
 * The benefits as Active Effect data, mechanics only (docs/PLAN.md 8.6,
 * M6 part 2): Foundry v14 changes (`type` strings) with dnd5e 6.1.2 keys,
 * and a duration Foundry counts down, or none for Zhentarim Reconnaissance,
 * which lasts until the journey ends (docs/PLAN.md 8.13).
 * Names and descriptions come from the language file. Bigby's Burden and
 * Kiss of the Spider Queen copy what dnd5e's SRD spells Enlarge and Spider
 * Climb do.
 */
export interface EffectChange {
  readonly key: string;
  readonly type: "add" | "upgrade";
  readonly value: string | number;
  /** Foundry v14's phase; "final" for what dnd5e works out late. */
  readonly phase?: "final";
}

export interface Benefit {
  /** One benefit per slot and character; a new one replaces the old. */
  readonly slot: string;
  readonly kind: "drink" | "training" | "fortify" | "room";
  /**
   * The drink, the trainer, "fortify", or a book room's kind: the
   * language key's last part.
   */
  readonly name: string;
  /** The skill, weapon or saves it names, if any. */
  readonly detail?: string;
  /** None: no fixed end, it lasts until the owner or a GM deletes it. */
  readonly duration: {
    readonly value: number;
    readonly units: "hours" | "days";
  } | null;
  readonly changes: readonly EffectChange[];
}

export { TRAINING_SKILLS, type TrainingSkill } from "./skills.ts";

export { ABILITIES, type Ability } from "./skills.ts";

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
  trainer: Coach,
  pick: TrainingPick,
  proficient: boolean,
): readonly EffectChange[] {
  if ((trainer === "skills" || trainer === HARPER) && pick.skill)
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
 * mastery to a trainee already proficient with it, else proficiency. The
 * Harper's is the Harper Hideout's own, in a slot apart from a Training
 * Area's, so both can last together.
 */
export function trainingBenefit(
  trainer: Coach,
  pick: TrainingPick,
  proficient: boolean,
): Benefit {
  const detail = trainer === "weapon" ? pick.weapon : pick.skill;
  const harper = trainer === HARPER;
  return {
    slot: harper ? `room.${HARPER_HIDEOUT}` : "training",
    kind: harper ? "room" : "training",
    name: harper ? HARPER_HIDEOUT : trainer,
    ...(detail && (harper || trainer === "skills" || trainer === "weapon")
      ? { detail }
      : {}),
    duration: A_WEEK,
    changes: trainingChanges(trainer, pick, proficient),
  };
}

/** The book rooms whose order ends with a benefit of their own. */
export type BenefitRoom =
  typeof AMETHYST_DEN | typeof ZHENTARIM_STATION | typeof DRAGONMARK_OUTPOST;

const ROOM_BENEFITS: Readonly<
  Record<BenefitRoom, Pick<Benefit, "duration" | "changes">>
> = {
  // Psionic training: resistance to psychic damage for 7 days.
  [AMETHYST_DEN]: {
    duration: A_WEEK,
    changes: [change("system.traits.dr.value", "add", "psychic")],
  },
  // Reconnaissance: advantage on Survival until the journey ends. dnd5e
  // can't limit it to foraging and navigating, as the book does.
  [ZHENTARIM_STATION]: {
    duration: null,
    changes: [change("system.skills.sur.roll.mode", "add", 1)],
  },
  // One more level 2 slot until the next long rest (the rest's code ends
  // it). dnd5e works a slot's max out late: only a final change counts.
  [DRAGONMARK_OUTPOST]: {
    duration: null,
    changes: [
      { ...change("system.spells.spell2.max", "add", 1), phase: "final" },
    ],
  },
};

/** A book room's own benefit, in a slot of that room's alone. */
export function roomBenefit(room: BenefitRoom): Benefit {
  return {
    slot: `room.${room}`,
    kind: "room",
    name: room,
    ...ROOM_BENEFITS[room],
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
