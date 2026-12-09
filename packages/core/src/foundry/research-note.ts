import { MODULE_ID } from "../constants.ts";
import { questionFits } from "../domain/order-questions.ts";
import { readNote, type ResearchNote } from "../domain/research.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import { orderRecordOf } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The owner's note for research at a lore room (docs/PLAN.md 8.6) or a
 * noble's Recruit (docs/PLAN-FAERUN-ROOMS.md 3.3), as the GM's client
 * copies it into the order record: read with limits, and only when the
 * order asks for one of that kind. The recorded copy is what the outcome
 * uses, so editing the flag later changes nothing.
 */
export function researchNoteOf(
  facility: FacilityItem,
  order: string,
): ResearchNote | null {
  const note = readNote(flag(facility, FLAG.researchNote));
  return note && questionFits(roomKind(facility), order, note) ? note : null;
}

/** Keys that set (or clear) a facility's note, for a run's replay. */
export function noteUpdate(
  note: ResearchNote | undefined,
): Readonly<Record<string, unknown>> {
  return { [`flags.${MODULE_ID}.${FLAG.researchNote}`]: note ?? deletion() };
}

/** The note the GM's client recorded for the room's research, if any. */
export function recordedNote(
  facility: FacilityItem,
  bastion: ActorDocument,
): ResearchNote | null {
  const record = orderRecordOf(bastion, facility.id);
  return record?.order === "research" ? record.note : null;
}

/**
 * Once the GM's client has recorded an order, the room's note is spent:
 * a later research used without the question can't reuse it.
 */
export async function forgetNote(facility: FacilityItem): Promise<void> {
  if (flag(facility, FLAG.researchNote) === undefined) return;
  await facility.update(noteUpdate(undefined));
}
