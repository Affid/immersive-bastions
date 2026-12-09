import {
  AMETHYST_DEN,
  HARPER_HIDEOUT,
  TOURNAMENT_FIELD,
  ZHENTARIM_STATION,
} from "./faerun-rooms.ts";
import { GAMING_HALL } from "./gaming-hall.ts";
import {
  DRAGONMARK_OUTPOST,
  isHelm,
  MANIFEST_ZONE,
} from "./khorvaire-rooms.ts";
import { asksNote } from "./research.ts";
import { OBSERVATORY, THEATER } from "./rest-rooms.ts";

/**
 * Orders dnd5e finishes with no effect that the module gives one
 * (docs/PLAN.md 8.6), keyed by the facility's kind (`room-kind.ts`) and
 * the order: the lore rooms' research, the Gaming Hall's trade, the
 * Training Area's, Observatory's and Theater's Empower, and the Heroes of
 * Faerûn rooms' (docs/PLAN.md 8.13): the Amethyst Dragon Den's
 * Harper Hideout's and Tournament Field's Empower and the Zhentarim
 * Travel Station's Research; the Manifest Zone's Empower; the Dragonmark
 * Outpost's House Favor (docs/PLAN-KHORVAIRE-ROOMS.md 4.3); a helm's
 * Travel (5). The work runs
 * on the active GM's client, from the GM's chunk.
 */
export type OutcomeKind =
  | "research"
  | "winnings"
  | "training"
  | "gift"
  | "theater"
  | "tournament"
  | "den"
  | "harper"
  | "reconnaissance"
  | "manifest"
  | "favor"
  | "travel";

const TRAINING_AREA = "trainingArea";

export function outcomeOf(
  subtype: string,
  order: string,
): OutcomeKind | undefined {
  if (asksNote(subtype, order)) return "research";
  if (subtype === GAMING_HALL && order === "trade") return "winnings";
  if (subtype === ZHENTARIM_STATION && order === "research")
    return "reconnaissance";
  if (subtype === TOURNAMENT_FIELD && order === "empower") return "tournament";
  if (order === "empower") {
    if (subtype === TRAINING_AREA) return "training";
    if (subtype === OBSERVATORY) return "gift";
    if (subtype === THEATER) return "theater";
    if (subtype === AMETHYST_DEN) return "den";
    if (subtype === HARPER_HIDEOUT) return "harper";
    if (subtype === MANIFEST_ZONE) return "manifest";
    if (subtype === DRAGONMARK_OUTPOST) return "favor";
    if (isHelm(subtype)) return "travel";
  }
  return undefined;
}

export function hasOutcome(subtype: string, order: string): boolean {
  return outcomeOf(subtype, order) !== undefined;
}
