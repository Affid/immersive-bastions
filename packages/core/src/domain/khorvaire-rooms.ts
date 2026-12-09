/**
 * The Forge of the Artificer rooms whose results part 3 of the setting
 * books' rooms gives (docs/PLAN.md 8.13), by kind (`room-kind.ts`):
 * dnd5e's identifiers for the book's rooms, which have no subtype, and
 * the Artificer's Forge, which borrows the Workshop's. Facts only, no
 * book text.
 */
export { ARTIFICERS_FORGE } from "./room-kind.ts";
export const CONSTRUCT_FORGE = "construct-forge";
export const DRAGONMARK_OUTPOST = "dragonmark-outpost";
export const INQUISITIVE_AGENCY = "inquisitive-agency";
export const KUNDARAK_VAULT = "kundarak-vault";
export const LYRANDAR_HELM = "lyrandar-helm";
export const MANIFEST_ZONE = "manifest-zone";
export const MUSEUM = "museum";
export const NAVIGATORS_HELM = "navigators-helm";
export const ORIEN_HELM = "orien-helm";

/** The helms that move a bastion (docs/PLAN-KHORVAIRE-ROOMS.md 5). */
export const isHelm = (kind: string): boolean =>
  kind === LYRANDAR_HELM || kind === NAVIGATORS_HELM || kind === ORIEN_HELM;

/** A helm's Empower is its Travel. */
export const isTravel = (kind: string, order: string): boolean =>
  order === "empower" && isHelm(kind);

/** The order travel stops and a move makes settle: the Agency's, the Zone's. */
export function settlingOrder(kind: string): string | undefined {
  if (kind === INQUISITIVE_AGENCY) return "research";
  return kind === MANIFEST_ZONE ? "empower" : undefined;
}
