/**
 * Staffing a bastion (docs/PLAN.md, 8.4): how many hirelings a room
 * still needs, how many defenders a recruit order adds, and names.
 */

/** Hirelings to add so a room's slots are full; none when over. */
export function missingHirelings(current: number, max: number | null): number {
  return Math.max(0, (max ?? 0) - current);
}

/** A Barrack recruits up to four defenders per order. */
export const DEFENDERS_PER_RECRUIT = 4;

/** Defenders a recruit order adds, within the room's capacity. */
export function recruitedDefenders(
  current: number,
  max: number | null,
): number {
  return Math.min(DEFENDERS_PER_RECRUIT, Math.max(0, (max ?? 0) - current));
}

/** Hireling names, the module's own; any list a GM prefers can replace it. */
export const HIRELING_NAMES: readonly string[] = [
  "Alden",
  "Brina",
  "Corvin",
  "Dagny",
  "Edric",
  "Fenna",
  "Garrick",
  "Hesper",
  "Ilsa",
  "Jory",
  "Kestrel",
  "Lio",
  "Marta",
  "Nils",
  "Orla",
  "Pell",
  "Quill",
  "Rhosyn",
  "Sabine",
  "Tobin",
  "Una",
  "Varo",
  "Wren",
  "Ysolde",
  "Bram",
  "Cela",
  "Doran",
  "Elsbeth",
  "Finch",
  "Greta",
  "Halvar",
  "Isolde",
];

/** A name for the `n`th pick, from a random index. */
export function hirelingName(randomIndex: number): string {
  const names = HIRELING_NAMES;
  return (
    names[((randomIndex % names.length) + names.length) % names.length] ??
    "Hireling"
  );
}
