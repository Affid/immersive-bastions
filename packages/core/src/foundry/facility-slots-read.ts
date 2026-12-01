import type { FacilityKind } from "../domain/next-steps.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * What dnd5e counts a character's facility slots from: its level, the
 * facilities that count against the limits, and dnd5e's slot table.
 * Read for the sheet's tab in the entry and for the Bastion window's
 * Facilities tab; the rules that turn it into free slots
 * (`domain/next-steps.ts`) stay in the chunks.
 */

export interface SlotInput {
  readonly level: number;
  /** Facilities that count against dnd5e's limits, by kind. */
  readonly chosen: Readonly<Record<FacilityKind, number>>;
  /** dnd5e's `CONFIG.DND5E.facilities.advancement`, unchecked. */
  readonly advancement: unknown;
}

/** `CONFIG.DND5E.facilities.advancement`, as dnd5e's tab reads it. */
function liveAdvancement(): unknown {
  const config = (
    globalThis as {
      CONFIG?: { DND5E?: { facilities?: { advancement?: unknown } } };
    }
  ).CONFIG;
  return config?.DND5E?.facilities?.advancement;
}

/** Basic facilities and the special ones that aren't free, as dnd5e counts. */
function chosenOf(
  facilities: readonly FacilityItem[],
): Readonly<Record<FacilityKind, number>> {
  const free = (f: FacilityItem): boolean =>
    (f.system as { free?: unknown }).free === true;
  return {
    basic: facilities.filter((f) => f.system.type.value === "basic").length,
    special: facilities.filter(
      (f) => f.system.type.value === "special" && !free(f),
    ).length,
  };
}

export function readSlotInput(
  character: ActorDocument,
  advancement: () => unknown = liveAdvancement,
): SlotInput {
  const facilities = character.items.filter(isFacility) as FacilityItem[];
  return {
    level: character.system.details?.level ?? 0,
    chosen: chosenOf(facilities),
    advancement: advancement(),
  };
}
