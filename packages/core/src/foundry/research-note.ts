import { MODULE_ID } from "../constants.ts";
import {
  asksNote,
  noteFits,
  readNote,
  type ResearchNote,
} from "../domain/research.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The owner's note for research at a lore room (docs/PLAN.md 8.6), as the
 * GM's client copies it into the order record: read with limits, and only
 * when the room asks for one of that kind. The recorded copy is what the
 * outcome uses, so editing the flag later changes nothing.
 */
export function researchNoteOf(
  facility: FacilityItem,
  order: string,
): ResearchNote | null {
  const subtype = facility.system.type.subtype;
  if (!asksNote(subtype, order)) return null;
  const note = readNote(flag(facility, FLAG.researchNote));
  return note && noteFits(subtype, note) ? note : null;
}

/** Keys that set (or clear) a facility's note, for a run's replay. */
export function noteUpdate(
  note: ResearchNote | undefined,
): Readonly<Record<string, unknown>> {
  return { [`flags.${MODULE_ID}.${FLAG.researchNote}`]: note ?? deletion() };
}
