import { facilityCharmOf, type FacilityCharm } from "./charms.ts";
import { pickSlot } from "./spell-slots.ts";

/**
 * What a bastion gives its owner on a rest (docs/PLAN.md 8.6, M6 part 3).
 * Long rest at the bastion: each usable charm room's charm not already
 * held. Short rest at the bastion: the Workshop's Heroic Inspiration and
 * the Sacristy's spell slot, each once per long rest. Resting at the
 * bastion counts as resting in the Workshop, Observatory or Demiplane
 * (the owner's choice 3). Temp HP from the Sanctum's and Demiplane's
 * Empower come at long rests while their effect lasts.
 */
export type RestKind = "short" | "long";

export interface RestRoom {
  readonly id: string;
  readonly subtype: string;
  /** Built and not shut down. */
  readonly usable: boolean;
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

export const WORKSHOP = "workshop";
export const SACRISTY = "sacristy";
export const DEMIPLANE = "demiplane";
export const SANCTUM = "sanctum";

export interface OwnerRest {
  readonly kind: RestKind;
  readonly atBastion: boolean;
  readonly rooms: readonly RestRoom[];
  /** Facility charms the owner still holds. */
  readonly held: readonly FacilityCharm[];
  readonly marks: RestMarks;
  /** Whether the owner has Heroic Inspiration already. */
  readonly inspired: boolean;
  /** Spell levels 1 to 5 with a spent slot, after dnd5e's own recovery. */
  readonly spent: readonly number[];
  readonly slotPick: number | null;
}

export interface CharmGrant {
  readonly key: FacilityCharm;
  readonly facilityId: string;
}

export interface OwnerGrant {
  readonly charms: readonly CharmGrant[];
  readonly inspiration: boolean;
  /** The spell level whose slot comes back. */
  readonly slot: number | null;
  readonly marks: RestMarks;
}

const usableRoom = (rooms: readonly RestRoom[], subtype: string): boolean =>
  rooms.some((r) => r.usable && r.subtype === subtype);

function charmsFor(rest: OwnerRest): readonly CharmGrant[] {
  const grants: CharmGrant[] = [];
  for (const room of rest.rooms) {
    const key = facilityCharmOf(room.subtype);
    if (!key || !room.usable || rest.held.includes(key)) continue;
    if (!grants.some((g) => g.key === key))
      grants.push({ key, facilityId: room.id });
  }
  return grants;
}

function shortGrant(rest: OwnerRest): OwnerGrant {
  const inspiration =
    !rest.marks.workshop && !rest.inspired && usableRoom(rest.rooms, WORKSHOP);
  const slot =
    !rest.marks.sacristy && usableRoom(rest.rooms, SACRISTY)
      ? pickSlot(rest.spent, rest.slotPick)
      : null;
  return {
    charms: [],
    inspiration,
    slot,
    marks: {
      workshop: rest.marks.workshop || inspiration,
      sacristy: rest.marks.sacristy || slot !== null,
    },
  };
}

export function ownerGrant(rest: OwnerRest): OwnerGrant {
  if (rest.kind === "long")
    return {
      charms: rest.atBastion ? charmsFor(rest) : [],
      inspiration: false,
      slot: null,
      marks: NO_MARKS,
    };
  if (!rest.atBastion)
    return { charms: [], inspiration: false, slot: null, marks: rest.marks };
  return shortGrant(rest);
}

/** The dialog's box when there was one, else presence; never when away. */
export function restAtBastion(
  box: boolean | null,
  presence: { readonly away: boolean; readonly outOfCommission: boolean },
): boolean {
  if (presence.away || presence.outOfCommission) return false;
  return box ?? true;
}

/** A Sanctum's or Demiplane's Empower that lasts on the resting character. */
export interface Rite {
  readonly kind: "rites" | "resilience";
  readonly ownerLevel: number;
}

const RESILIENCE_TIMES = 5;

/** The best temp HP the character's rites give on this rest; 0 for none. */
export function restTempHp(
  kind: RestKind,
  atBastion: boolean,
  rites: readonly Rite[],
): number {
  if (kind !== "long") return 0;
  const amounts = rites.map((rite) => {
    const level = Number.isFinite(rite.ownerLevel)
      ? Math.floor(rite.ownerLevel)
      : 0;
    if (rite.kind === "rites") return level;
    return atBastion ? level * RESILIENCE_TIMES : 0;
  });
  return Math.max(0, ...amounts);
}

/** Temp HP only ever go up to a higher amount; null when nothing changes. */
export function tempAfter(current: number, amount: number): number | null {
  return amount > current ? amount : null;
}

const REST_ROOMS: ReadonlySet<string> = new Set([
  "arcaneStudy",
  "sanctuary",
  "reliquary",
  SANCTUM,
  "observatory",
  WORKSHOP,
  SACRISTY,
  DEMIPLANE,
]);

/** Whether rooms of these subtypes give anything on a rest at the bastion. */
export function hasRestBenefit(subtypes: readonly string[]): boolean {
  return subtypes.some((s) => REST_ROOMS.has(s));
}

export function readRestMarks(raw: unknown): RestMarks {
  if (typeof raw !== "object" || raw === null) return NO_MARKS;
  const { workshop, sacristy } = raw as Readonly<Record<string, unknown>>;
  return { workshop: workshop === true, sacristy: sacristy === true };
}
