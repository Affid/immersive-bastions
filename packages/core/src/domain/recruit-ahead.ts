/**
 * What a Menagerie or War Room will have when a queued recruit's week
 * comes (docs/PLAN-M4-LEFTOVERS.md 4.1): the room now, plus the running
 * recruit and the recruits queued before it. The queue's dialogs offer
 * only what can be had then; the run checks again against the room as it
 * is when it replays the order.
 */
import type { RecruitChoice } from "./recruit.ts";
import { MAX_LIEUTENANTS } from "./war-room.ts";

export interface RecruitsAhead {
  /** The sizes of the creatures coming. */
  readonly sizes: readonly string[];
  readonly lieutenants: number;
  /** Soldiers are coming, so an army will exist. */
  readonly soldiers: boolean;
}

export const NOTHING_AHEAD: RecruitsAhead = Object.freeze({
  sizes: [],
  lieutenants: 0,
  soldiers: false,
});

/** What the recruits before this one bring in, in the order given. */
export function recruitsAhead(
  choices: readonly (RecruitChoice | undefined)[],
): RecruitsAhead {
  return choices.reduce<RecruitsAhead>((ahead, choice) => {
    if (choice?.kind === "creature")
      return { ...ahead, sizes: [...ahead.sizes, choice.size] };
    if (choice?.kind === "lieutenant")
      return { ...ahead, lieutenants: ahead.lieutenants + 1 };
    if (choice?.kind === "soldiers") return { ...ahead, soldiers: true };
    return ahead;
  }, NOTHING_AHEAD);
}

/** The Menagerie's creatures' sizes once those ahead have come. */
export function housedAfter(
  housed: readonly (string | undefined)[],
  ahead: RecruitsAhead,
): readonly (string | undefined)[] {
  return [...housed, ...ahead.sizes];
}

export interface TroopState {
  readonly lieutenants: number;
  readonly hasArmy: boolean;
}

/** The War Room's troops once those ahead have come. */
export function troopsAfter(now: TroopState, ahead: RecruitsAhead): TroopState {
  return {
    lieutenants: Math.min(now.lieutenants + ahead.lieutenants, MAX_LIEUTENANTS),
    hasArmy: now.hasArmy || ahead.soldiers,
  };
}
