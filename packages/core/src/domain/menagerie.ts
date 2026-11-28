/**
 * The Menagerie's creatures (docs/PLAN.md, 8.4): space by size and price
 * by challenge rating, as the DMG's rules give them.
 */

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

/** The space a creature takes, in quarters; none for Huge and up. */
export function creatureSpace(size: unknown): number | undefined {
  if (size === "lg") return LARGE;
  return typeof size === "string" && CREATURE_SIZES.includes(size)
    ? QUARTER
    : undefined;
}

/** Space the creatures take; an unknown size counts as Large. */
export function spaceUsed(sizes: readonly (string | undefined)[]): number {
  return sizes.reduce((sum, size) => sum + (creatureSpace(size) ?? LARGE), 0);
}

export function spaceLeft(sizes: readonly (string | undefined)[]): number {
  return Math.max(0, MENAGERIE_SPACE - spaceUsed(sizes));
}

export type CreatureRefusal = "cr" | "size" | "space";

export interface CreatureTraits {
  readonly cr: unknown;
  readonly size: unknown;
}

/** Why a creature can't join the Menagerie, if it can't. */
export function checkCreature(
  creature: CreatureTraits,
  housed: readonly (string | undefined)[],
): CreatureRefusal | undefined {
  if (creaturePrice(creature.cr) === undefined) return "cr";
  const space = creatureSpace(creature.size);
  if (space === undefined) return "size";
  return space > spaceLeft(housed) ? "space" : undefined;
}

export interface DefenderTraits {
  readonly role: unknown;
  readonly ownerUuid: unknown;
  readonly defends: unknown;
}

/**
 * Whether a defender counts in an attack: all do, except the character's
 * own Menagerie creature whose owner chose that it doesn't defend. A
 * `defends` flag on anyone else, or in another facility, changes nothing.
 */
export function defendsInAttack(
  staff: DefenderTraits,
  characterUuid: string,
  subtype: string,
): boolean {
  return !(
    subtype === MENAGERIE &&
    staff.role === "creature" &&
    staff.ownerUuid === characterUuid &&
    staff.defends === false
  );
}
