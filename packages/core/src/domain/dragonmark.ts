/**
 * The Dragonmark Outpost (docs/PLAN-KHORVAIRE-ROOMS.md 4.3), what the
 * entry's House Favor check and the GM's chunk share: a house read from
 * its flag, dnd5e's renown with it, House Favor's rule. The 13 houses
 * themselves are the Bastion window's (`dragonmark-marks.ts`); here a
 * house is any lower-case word, so the entry stays small.
 */
export const readHouse = (raw: unknown): string | undefined =>
  typeof raw === "string" && /^[a-z]{1,20}$/.test(raw) ? raw : undefined;

/** dnd5e makes "house-cannith" of "House Cannith". */
export const houseFaction = (house: string): string => `house-${house}`;

export const readFavorAt = (raw: unknown): number | undefined =>
  Number.isSafeInteger(raw) && Math.abs(raw as number) <= 1000
    ? (raw as number)
    : undefined;

interface Doc {
  readonly type: string;
  readonly system: unknown;
}

interface Modifier {
  readonly faction?: unknown;
  readonly value?: unknown;
}

/** Renown items' modifiers for the faction, summed as dnd5e does. */
export function renownWith(items: readonly Doc[], faction: string): number {
  return items
    .filter((item) => item.type === "renown")
    .flatMap(
      (item) =>
        (item.system as { modifiers?: Modifier[] } | null)?.modifiers ?? [],
    )
    .filter((m) => m.faction === faction && Number.isSafeInteger(m.value))
    .reduce((sum, m) => sum + (m.value as number), 0);
}

/** Once used at a renown, House Favor waits for a higher one. */
export const favorRefused = (at: number | undefined, renown: number): boolean =>
  at !== undefined && renown <= at;
