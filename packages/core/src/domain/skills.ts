/** dnd5e's six abilities, in the d6's order for Fortify Self. */
export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];

/** The Skills Expert trainer's five skills, by dnd5e key (M6 part 2). */
export const TRAINING_SKILLS = ["acr", "ath", "prf", "slt", "ste"] as const;
/** A Harper Hideout's Harper's three (docs/PLAN-FAERUN-ROOMS.md 3.2). */
const HARPER_SKILLS = ["dec", "inv", "prf"] as const;
export type TrainingSkill =
  (typeof TRAINING_SKILLS)[number] | (typeof HARPER_SKILLS)[number];

/** The Harper Hideout's trainer, never a Training Area's. */
export const HARPER = "harper";

/** The skills a trainer teaches, one picked per trainee; none for others. */
export function skillsFor(trainer: string): readonly TrainingSkill[] {
  if (trainer === HARPER) return HARPER_SKILLS;
  return trainer === "skills" ? TRAINING_SKILLS : [];
}

export function isTrainingSkill(value: unknown): value is TrainingSkill {
  return [...TRAINING_SKILLS, ...HARPER_SKILLS].includes(value as never);
}
