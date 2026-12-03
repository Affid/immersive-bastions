import { MODULE_ID } from "../constants.ts";
import { bookOf } from "../domain/book-rooms.ts";

/**
 * What a facility is for, in a line on its card (docs/PLAN.md 8.9):
 * one line per dnd5e special facility (by its kind, `room-kind.ts`), one
 * per setting book room (8.13), one for every basic facility, none for a
 * subtype dnd5e doesn't list.
 */

export const ABOUT_SUBTYPES: readonly string[] = [
  "arcaneStudy",
  "armory",
  "barrack",
  "garden",
  "library",
  "sanctuary",
  "smithy",
  "storehouse",
  "workshop",
  "gamingHall",
  "greenhouse",
  "laboratory",
  "sacristy",
  "scriptorium",
  "stable",
  "teleportationCircle",
  "theater",
  "trainingArea",
  "trophyRoom",
  "archive",
  "meditationChamber",
  "menagerie",
  "observatory",
  "pub",
  "reliquary",
  "demiplane",
  "guildhall",
  "sanctum",
  "warRoom",
];

const G = `${MODULE_ID}.guide.about`;
const B = `${MODULE_ID}.books.about`;

/** The language key of a facility's line, by its type and room kind. */
export function aboutKey(kind: unknown, subtype: unknown): string | undefined {
  if (kind === "basic") return `${G}.basic`;
  if (kind !== "special" || typeof subtype !== "string") return undefined;
  if (bookOf(subtype)) return `${B}.${subtype}`;
  return ABOUT_SUBTYPES.includes(subtype) ? `${G}.${subtype}` : undefined;
}
