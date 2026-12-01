import { MODULE_ID } from "../constants.ts";

/**
 * What a facility is for, in a line on its card (docs/PLAN-UX.md 3.3):
 * one line per dnd5e special facility (`system.type.subtype`), one for
 * every basic facility, none for a subtype dnd5e doesn't list.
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

/** The language key of a facility's line, by its kind and subtype. */
export function aboutKey(kind: unknown, subtype: unknown): string | undefined {
  if (kind === "basic") return `${G}.basic`;
  if (kind !== "special" || typeof subtype !== "string") return undefined;
  return ABOUT_SUBTYPES.includes(subtype) ? `${G}.${subtype}` : undefined;
}
