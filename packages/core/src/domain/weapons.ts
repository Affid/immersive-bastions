/**
 * dnd5e's base weapon kinds (`CONFIG.DND5E.weaponIds` in 6.1.2), each
 * Simple or Martial, for the Weapon Expert trainer (docs/PLAN.md 8.6):
 * proficiency with one kind, or its mastery when already proficient.
 */
const SIMPLE = [
  "club",
  "dagger",
  "greatclub",
  "handaxe",
  "javelin",
  "lighthammer",
  "mace",
  "quarterstaff",
  "sickle",
  "spear",
  "dart",
  "lightcrossbow",
  "shortbow",
  "sling",
] as const;

const MARTIAL = [
  "battleaxe",
  "flail",
  "glaive",
  "greataxe",
  "greatsword",
  "halberd",
  "lance",
  "longsword",
  "maul",
  "morningstar",
  "pike",
  "rapier",
  "scimitar",
  "shortsword",
  "trident",
  "warpick",
  "warhammer",
  "whip",
  "blowgun",
  "handcrossbow",
  "heavycrossbow",
  "longbow",
  "musket",
  "pistol",
] as const;

export const WEAPONS: readonly string[] = Object.freeze([
  ...SIMPLE,
  ...MARTIAL,
]);

export function isWeapon(key: unknown): key is string {
  return typeof key === "string" && WEAPONS.includes(key);
}

/** dnd5e's proficiency key for the weapon's category. */
export function weaponCategory(key: string): "sim" | "mar" {
  return (SIMPLE as readonly string[]).includes(key) ? "sim" : "mar";
}
