import { GAMING_HALL } from "./gaming-hall.ts";
import { asksNote } from "./research.ts";
import { OBSERVATORY, THEATER } from "./rest-rooms.ts";

/**
 * Orders dnd5e finishes with no effect that the module gives one
 * (docs/PLAN.md 8.6), keyed by the facility's subtype and the order: the
 * lore rooms' research, the Gaming Hall's trade, and the Training
 * Area's, Observatory's and Theater's Empower. The work runs on the
 * active GM's client, from the GM's chunk.
 */
export type OutcomeKind =
  "research" | "winnings" | "training" | "gift" | "theater";

const TRAINING_AREA = "trainingArea";

export function outcomeOf(
  subtype: string,
  order: string,
): OutcomeKind | undefined {
  if (asksNote(subtype, order)) return "research";
  if (subtype === GAMING_HALL && order === "trade") return "winnings";
  if (order === "empower") {
    if (subtype === TRAINING_AREA) return "training";
    if (subtype === OBSERVATORY) return "gift";
    if (subtype === THEATER) return "theater";
  }
  return undefined;
}

export function hasOutcome(subtype: string, order: string): boolean {
  return outcomeOf(subtype, order) !== undefined;
}
