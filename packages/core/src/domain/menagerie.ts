/**
 * The Menagerie's creatures (docs/PLAN.md, 8.4): space by size and price
 * by challenge rating, as the DMG's rules give them.
 */

import { constructOf } from "./constructs.ts";
import { CONSTRUCT_FORGE } from "./khorvaire-rooms.ts";
import { GROVE } from "./room-kind.ts";

export const MENAGERIE = "menagerie";
/** Defender slots dnd5e should draw: sixteen Small or Medium creatures. */
export const MENAGERIE_SLOTS = 16;
/** Space in quarters of a Large creature's enclosure: four Large. */
export const MENAGERIE_SPACE = 16;
export const MAX_CREATURE_CR = 3;
/** dnd5e's size keys the Menagerie can house. */
export const CREATURE_SIZES: readonly string[] = ["tiny", "sm", "med", "lg"];

const LARGE = 4;
const QUARTER = 1;

/** The highest challenge rating each price covers, cheapest first. */
const PRICES: readonly (readonly [number, number])[] = [
  [0.125, 50],
  [0.25, 250],
  [0.5, 500],
  [1, 1000],
  [2, 2000],
  [3, 3500],
];

/** A creature's price in gold pieces; none above CR 3. */
export function creaturePrice(cr: unknown): number | undefined {
  if (typeof cr !== "number" || !Number.isFinite(cr) || cr < 0)
    return undefined;
  return PRICES.find(([upTo]) => cr <= upTo)?.[1];
}

const FRACTIONS: Readonly<Record<string, string>> = {
  "0.125": "1/8",
  "0.25": "1/4",
  "0.5": "1/2",
};

/** A challenge rating as players read it: 1/8, 1/4, 1/2, 1, 2... */
export function crLabel(cr: number): string {
  return FRACTIONS[String(cr)] ?? String(cr);
}

/** A room that houses creatures: its space and what it takes. */
export interface CreatureRoom {
  /** Its space, in the units of `units`. */
  readonly space: number;
  /** The space a creature of each size takes; other sizes can't come. */
  readonly units: Readonly<Record<string, number>>;
  /** The units a Large creature takes, for "room for N Large". */
  readonly large: number;
  /** The creature types it takes; any when absent. */
  readonly types?: readonly string[];
  /** The highest challenge rating it takes. */
  readonly maxCr: number;
  /** Creatures come free; else priced by challenge rating. */
  readonly free?: boolean;
  /**
   * Creatures come only from the room's own list (`constructs.ts`), at
   * its gold and days, with no space limit; its places grow with them.
   */
  readonly listed?: true;
  /** Where its messages are in the language file. */
  readonly strings: string;
}

/** In quarters of a Large creature's enclosure. */
export const MENAGERIE_ROOM: CreatureRoom = Object.freeze({
  space: MENAGERIE_SPACE,
  units: Object.freeze({ tiny: QUARTER, sm: QUARTER, med: QUARTER, lg: LARGE }),
  large: LARGE,
  maxCr: MAX_CREATURE_CR,
  strings: "menagerie",
});

/**
 * The Emerald Enclave Grove (Heroes of Faerûn, 8.13): one Huge creature
 * or two Large; four Small or Medium, or eight Tiny, in a Large one's
 * place. In eighths of a Large creature.
 */
export { GROVE };
const GROVE_ROOM: CreatureRoom = Object.freeze({
  space: 16,
  units: Object.freeze({ tiny: 1, sm: 2, med: 2, lg: 8, huge: 16 }),
  large: 8,
  types: Object.freeze(["plant", "fey", "celestial"]),
  // The book's list goes up to the Treant's 9.
  maxCr: 9,
  free: true,
  strings: "grove",
});

/** The Construct Forge (Forge of the Artificer): its own list's constructs. */
const CONSTRUCT_ROOM: CreatureRoom = Object.freeze({
  space: Number.POSITIVE_INFINITY,
  units: Object.freeze({}),
  large: 1,
  maxCr: 30,
  listed: true,
  strings: "constructs",
});

/** The room's creature rules by kind; none for a room that houses none. */
export function creatureRoom(kind: string): CreatureRoom | undefined {
  if (kind === MENAGERIE) return MENAGERIE_ROOM;
  if (kind === CONSTRUCT_FORGE) return CONSTRUCT_ROOM;
  return kind === GROVE ? GROVE_ROOM : undefined;
}

/** The space a creature takes; none for a size the room can't house. */
export function creatureSpace(
  size: unknown,
  room: CreatureRoom = MENAGERIE_ROOM,
): number | undefined {
  return typeof size === "string" && Object.hasOwn(room.units, size)
    ? room.units[size]
    : undefined;
}

/** Space the creatures take; an unknown size counts as Large. */
export function spaceUsed(
  sizes: readonly (string | undefined)[],
  room: CreatureRoom = MENAGERIE_ROOM,
): number {
  return sizes.reduce(
    (sum, size) => sum + (creatureSpace(size, room) ?? room.large),
    0,
  );
}

export function spaceLeft(
  sizes: readonly (string | undefined)[],
  room: CreatureRoom = MENAGERIE_ROOM,
): number {
  return Math.max(0, room.space - spaceUsed(sizes, room));
}

/** What a creature costs the owner; none when the room can't price it. */
export function creatureCost(
  cr: unknown,
  room: CreatureRoom = MENAGERIE_ROOM,
): number | undefined {
  return room.free ? 0 : creaturePrice(cr);
}

export type CreatureRefusal = "cr" | "size" | "space" | "type" | "listed";

export interface CreatureTraits {
  readonly cr: unknown;
  readonly size: unknown;
  /** dnd5e's creature type, `system.details.type.value`. */
  readonly type?: unknown;
  /** Its compendium uuid, which a room with its own list checks. */
  readonly source?: unknown;
}

/** A listed room takes what its list names, read whole from its source. */
function checkListed(creature: CreatureTraits): CreatureRefusal | undefined {
  const known = constructOf(creature.source) !== undefined;
  const whole =
    typeof creature.cr === "number" && typeof creature.size === "string";
  return known && whole ? undefined : "listed";
}

/** Why a creature can't join the room, if it can't. */
export function checkCreature(
  creature: CreatureTraits,
  housed: readonly (string | undefined)[],
  room: CreatureRoom = MENAGERIE_ROOM,
): CreatureRefusal | undefined {
  if (room.listed) return checkListed(creature);
  const { cr } = creature;
  if (typeof cr !== "number" || !(cr >= 0 && cr <= room.maxCr)) return "cr";
  if (creatureCost(cr, room) === undefined) return "cr";
  if (room.types && !room.types.includes(String(creature.type))) return "type";
  const space = creatureSpace(creature.size, room);
  if (space === undefined) return "size";
  return space > spaceLeft(housed, room) ? "space" : undefined;
}

export interface DefenderTraits {
  readonly role: unknown;
  readonly ownerUuid: unknown;
  readonly defends: unknown;
}

/**
 * Whether a defender counts in an attack: all do, except the character's
 * own creature (Menagerie, Grove, Construct Forge) whose owner chose that
 * it doesn't defend. A `defends` flag on anyone else, or in another
 * facility, changes nothing.
 */
export function defendsInAttack(
  staff: DefenderTraits,
  characterUuid: string,
  subtype: string,
): boolean {
  return !(
    creatureRoom(subtype) !== undefined &&
    staff.role === "creature" &&
    staff.ownerUuid === characterUuid &&
    staff.defends === false
  );
}
