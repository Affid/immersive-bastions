/** dnd5e's six abilities, in the d6's order for Fortify Self. */
export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];

/** The Skills Expert trainer's five skills, by dnd5e key (M6 part 2). */
export const TRAINING_SKILLS = ["acr", "ath", "prf", "slt", "ste"] as const;
export type TrainingSkill = (typeof TRAINING_SKILLS)[number];

export function isTrainingSkill(value: unknown): value is TrainingSkill {
  return (TRAINING_SKILLS as readonly unknown[]).includes(value);
}
