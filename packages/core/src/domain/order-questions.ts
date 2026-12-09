import { bookOrder } from "./book-numbers.ts";
import { NOBLE_RESIDENCE } from "./faerun-rooms.ts";
import { isTravel } from "./khorvaire-rooms.ts";
import { noteKinds, type NoteKind, type ResearchNote } from "./research.ts";

/**
 * Orders that ask a note when issued or queued: research at a lore room
 * (docs/PLAN.md 8.6), the Noble Residence's Recruit, whose news names
 * whom and from where (docs/PLAN.md 8.13), and a helm's Travel, its
 * destination (docs/PLAN-KHORVAIRE-ROOMS.md 5). Apart from
 * `research.ts`, which the dialogs' chunk reads, so that chunk reaches
 * none of the entry's rules.
 */
const NEWS: readonly NoteKind[] = Object.freeze(["news"] as const);
const TRAVEL: readonly NoteKind[] = Object.freeze(["travel"] as const);

/** What issuing this order at this room asks first; none for others. */
export function questionKinds(
  kind: string,
  order: string,
): readonly NoteKind[] {
  if (order === "research") return noteKinds(kind);
  if (isTravel(kind, order)) return TRAVEL;
  return kind === NOBLE_RESIDENCE && order === "recruit" ? NEWS : [];
}

/** Whether issuing this order at this room asks a note first. */
export function asksQuestion(kind: string, order: string): boolean {
  return questionKinds(kind, order).length > 0;
}

/** Whether the note is one this order at this room asks for. */
export function questionFits(
  kind: string,
  order: string,
  note: ResearchNote,
): boolean {
  return questionKinds(kind, order).includes(note.kind);
}

/** The days an asked order is issued with: the book's, or a turn's. */
export function questionDays(
  kind: string,
  order: string,
  turnDays: number,
): number {
  return bookOrder(kind, order)?.days ?? turnDays;
}
