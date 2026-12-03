/**
 * What kind of room a facility is (docs/PLAN.md 8.13): its dnd5e subtype,
 * except for the setting books' rooms, which go by dnd5e's identifier. A
 * book room has no subtype, or borrows a DMG room's and must not get that
 * room's rules. Every table keyed by room reads this, never the subtype.
 */

export const CULT_ARCHIVE = "cult-of-the-dragon-archive";
export const GROVE = "emerald-enclave-grove";
export const ARTIFICERS_FORGE = "artificers-forge";

/**
 * The books' rooms that carry a DMG room's subtype, with that subtype:
 * the identifier counts only there, so a relabelled facility keeps its
 * own rules.
 */
const BORROWED: ReadonlyMap<string, string> = new Map([
  [CULT_ARCHIVE, "arcaneStudy"],
  [GROVE, "menagerie"],
  [ARTIFICERS_FORGE, "workshop"],
]);

export interface KindFacts {
  readonly system: {
    readonly type: { readonly subtype: string };
    readonly identifier?: unknown;
  };
}

export function roomKind(facility: KindFacts): string {
  const { subtype } = facility.system.type;
  const { identifier } = facility.system;
  const id = typeof identifier === "string" ? identifier : "";
  const borrowed = BORROWED.get(id);
  if (borrowed !== undefined) return borrowed === subtype ? id : subtype;
  return subtype === "" ? id : subtype;
}
