import { facilityCharmOf } from "./charms.ts";
import { NOBLE_RESIDENCE, ZHENTARIM_STATION } from "./faerun-rooms.ts";
import { ARTIFICERS_FORGE } from "./room-kind.ts";
import {
  NO_MARKS,
  SACRISTY,
  WORKSHOP,
  type FacilityCharm,
  type RestMarks,
} from "./rest-rooms.ts";
import { pickSlot } from "./spell-slots.ts";

/**
 * What a bastion gives its owner on a rest (docs/PLAN.md 8.6, M6 part 3).
 * Long rest at the bastion: each usable charm room's charm not already
 * held. Short rest at the bastion: the Workshop's Heroic Inspiration and
 * the Sacristy's spell slot, each once per long rest. Resting at the
 * bastion counts as resting in the Workshop, Observatory or Demiplane
 * (the owner's choice 3). Temp HP from the Sanctum's and Demiplane's
 * Empower come at long rests while their effect lasts. A long rest at
 * the bastion with a usable Zhentarim Travel Station says the group's
 * travel pace can be one step faster (docs/PLAN.md 8.13);
 * with a usable Lords' Alliance Noble Residence it gives Heroic
 * Inspiration, unless the owner has it or lent the rooms to a noble
 * (its Recruit runs, 3.3).
 */
export type RestKind = "short" | "long";

export interface RestRoom {
  readonly id: string;
  readonly subtype: string;
  /** Built and not shut down. */
  readonly usable: boolean;
  /** Its Recruit order runs. */
  readonly recruiting?: boolean;
}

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
  /** The Zhentarim Travel Station's travel pace, a card line only. */
  readonly pace: boolean;
  /** The Noble Residence's Heroic Inspiration, after a long rest. */
  readonly noble: boolean;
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
    pace: false,
    noble: false,
    marks: {
      workshop: rest.marks.workshop || inspiration,
      sacristy: rest.marks.sacristy || slot !== null,
    },
  };
}

/** The residence the owner still has: usable, not lent to a noble. */
const residence = (rooms: readonly RestRoom[]): boolean =>
  rooms.some(
    (r) => r.usable && r.subtype === NOBLE_RESIDENCE && r.recruiting !== true,
  );

export function ownerGrant(rest: OwnerRest): OwnerGrant {
  const home = rest.atBastion;
  if (rest.kind === "long")
    return {
      charms: home ? charmsFor(rest) : [],
      inspiration: false,
      slot: null,
      pace: home && usableRoom(rest.rooms, ZHENTARIM_STATION),
      noble: home && !rest.inspired && residence(rest.rooms),
      marks: NO_MARKS,
    };
  if (!home)
    return {
      charms: [],
      inspiration: false,
      slot: null,
      pace: false,
      noble: false,
      marks: rest.marks,
    };
  return shortGrant(rest);
}

/**
 * The items the Artificer's Forge gave one more charge, as the resting
 * client says: kept only for a rest at the bastion with a usable Forge
 * (docs/PLAN-KHORVAIRE-ROOMS.md 4.1).
 */
export function forgeCharged(
  atBastion: boolean,
  rooms: readonly RestRoom[],
  charged: readonly string[],
): readonly string[] {
  return atBastion && usableRoom(rooms, ARTIFICERS_FORGE) ? charged : [];
}

/** A Sanctum's or Demiplane's Empower that lasts on the resting character. */
export interface Rite {
  readonly kind: "rites" | "resilience";
  readonly ownerLevel: number;
}

const RESILIENCE_TIMES = 5;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const ID = /^[A-Za-z0-9]{1,64}$/;

/** The module's flag on a rite's effect: whose room it came from. */
export interface RiteFlag {
  readonly kind: Rite["kind"];
  readonly ownerUuid: string;
  readonly facilityId: string;
}

export function readRite(raw: unknown): RiteFlag | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { kind, ownerUuid, facilityId } = raw as Readonly<
    Record<string, unknown>
  >;
  if (kind !== "rites" && kind !== "resilience") return undefined;
  if (typeof ownerUuid !== "string" || !ACTOR_UUID.test(ownerUuid))
    return undefined;
  if (typeof facilityId !== "string" || !ID.test(facilityId)) return undefined;
  return { kind, ownerUuid, facilityId };
}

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

export {
  hasRestBenefit,
  NO_MARKS,
  readRestMarks,
  restAtBastion,
  type RestMarks,
} from "./rest-rooms.ts";
