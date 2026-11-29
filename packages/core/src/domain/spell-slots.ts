/**
 * The Sacristy's Spell Refreshment (docs/PLAN.md 8.6, M6 part 3): one
 * spent spell slot of level 5 or lower back after a short rest at the
 * bastion, the one picked in the rest dialog or the highest.
 */
export const SACRISTY_MAX_LEVEL = 5;

export interface SlotState {
  readonly level: number;
  readonly value: number;
  readonly max: number;
}

/** The levels 1 to 5 with a spent slot, lowest first. */
export function spentLevels(slots: readonly SlotState[]): readonly number[] {
  return slots
    .filter(
      (s) =>
        Number.isInteger(s.level) &&
        s.level >= 1 &&
        s.level <= SACRISTY_MAX_LEVEL &&
        Number.isFinite(s.value) &&
        Number.isFinite(s.max) &&
        s.value < s.max,
    )
    .map((s) => s.level)
    .sort((a, b) => a - b);
}

/** The pick when it is spent, else the highest spent level. */
export function pickSlot(
  spent: readonly number[],
  pick: number | null,
): number | null {
  if (pick !== null && spent.includes(pick)) return pick;
  return spent.length > 0 ? Math.max(...spent) : null;
}
