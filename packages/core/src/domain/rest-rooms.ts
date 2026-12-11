import { NOBLE_RESIDENCE, ZHENTARIM_STATION } from "./faerun-rooms.ts";

/**
 * The rooms M6 part 3 is about (docs/PLAN.md 8.6), kept apart from the
 * rules that use them so the entry reaches only this small file: which
 * rooms give something on a rest at the bastion, and the once-per-long-
 * rest marks the rest dialog reads. The Zhentarim Travel Station's
 * travel pace is a line on the rest card, the Lords' Alliance Noble
 * Residence gives Heroic Inspiration (docs/PLAN.md 8.13). The
 * Artificer's Forge gives the owner's magic items one more charge
 * (docs/PLAN.md 13, item 340). The Museum gives a studied
 * treasure's charm after a long rest (item 346), the Dragonmark
 * Outpost a level 2 slot (item 342).
 */
export const FACILITY_CHARMS = [
  "arcaneStudy",
  "sanctuary",
  "reliquary",
  "sanctum",
  "observatory",
] as const;
export type FacilityCharm = (typeof FACILITY_CHARMS)[number];

/** The Observatory's three charms (Eldritch Discovery). */
export const GIFT_CHARMS = ["darkvision", "heroism", "vitality"] as const;
export type GiftCharm = (typeof GIFT_CHARMS)[number];

export const WORKSHOP = "workshop";
export const SACRISTY = "sacristy";
export const DEMIPLANE = "demiplane";
export const SANCTUM = "sanctum";
export const THEATER = "theater";
export const OBSERVATORY = "observatory";
/**
 * `ARTIFICERS_FORGE` of room-kind.ts, written out: imported, it made the
 * bundler split room-kind.ts off the entry. A test keeps them equal.
 */
const ARTIFICERS_FORGE = "artificers-forge";
/** `MUSEUM` of khorvaire-rooms.ts, written out too; a test keeps them equal. */
const MUSEUM = "museum";
/** `DRAGONMARK_OUTPOST` of khorvaire-rooms.ts, written out the same way. */
const DRAGONMARK_OUTPOST = "dragonmark-outpost";

const REST_ROOMS: ReadonlySet<string> = new Set([
  ...FACILITY_CHARMS,
  WORKSHOP,
  SACRISTY,
  DEMIPLANE,
  ZHENTARIM_STATION,
  NOBLE_RESIDENCE,
  ARTIFICERS_FORGE,
  MUSEUM,
  DRAGONMARK_OUTPOST,
]);

/** Whether rooms of these kinds give anything on a rest at the bastion. */
export function hasRestBenefit(subtypes: readonly string[]): boolean {
  return subtypes.some((s) => REST_ROOMS.has(s));
}

/**
 * The dialog's box when there was one, else presence; never when away.
 * Here, not with the GM's rules, because the resting client reads it too.
 */
export function restAtBastion(
  box: boolean | null,
  presence: { readonly away: boolean; readonly outOfCommission: boolean },
): boolean {
  if (presence.away || presence.outOfCommission) return false;
  return box ?? true;
}

/** Once-per-long-rest benefits already taken, on the bastion actor. */
export interface RestMarks {
  readonly workshop: boolean;
  readonly sacristy: boolean;
}

export const NO_MARKS: RestMarks = Object.freeze({
  workshop: false,
  sacristy: false,
});

export function readRestMarks(raw: unknown): RestMarks {
  if (typeof raw !== "object" || raw === null) return NO_MARKS;
  const { workshop, sacristy } = raw as Readonly<Record<string, unknown>>;
  return { workshop: workshop === true, sacristy: sacristy === true };
}
