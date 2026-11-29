import { GAMING_HALL } from "./gaming-hall.ts";
import { asksNote } from "./research.ts";

/**
 * Orders dnd5e finishes with no effect that the module gives one
 * (docs/PLAN.md 8.6), keyed by the facility's subtype and the order: the
 * lore rooms' research and the Gaming Hall's trade. The work runs on the
 * active GM's client, from the GM's chunk.
 */
export type OutcomeKind = "research" | "winnings";

export function outcomeOf(
  subtype: string,
  order: string,
): OutcomeKind | undefined {
  if (asksNote(subtype, order)) return "research";
  if (subtype === GAMING_HALL && order === "trade") return "winnings";
  return undefined;
}

export function hasOutcome(subtype: string, order: string): boolean {
  return outcomeOf(subtype, order) !== undefined;
}
