/**
 * What kind of room a facility is (docs/PLAN.md 8.13): its dnd5e subtype,
 * except for the setting books' rooms, which go by dnd5e's identifier. A
 * book room has no subtype, or borrows a DMG room's and must not get that
 * room's rules. Every table keyed by room reads this, never the subtype.
 */

/** The books' rooms that carry a DMG room's subtype. */
const BORROWED: ReadonlySet<string> = new Set([
  "cult-of-the-dragon-archive",
  "emerald-enclave-grove",
  "artificers-forge",
]);

export interface KindFacts {
  readonly system: {
    readonly type: { readonly subtype: string };
    readonly identifier?: unknown;
  };
}

export function roomKind(facility: KindFacts): string {
  const { type, identifier } = facility.system;
  const id = typeof identifier === "string" ? identifier : "";
  return type.subtype === "" || BORROWED.has(id) ? id : type.subtype;
}
