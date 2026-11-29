/**
 * Room modes (docs/PLAN.md 8.6, M6 part 2): the Training Area's trainer,
 * the Pub's drinks on tap, the Archive's reference books and the
 * Sanctum's beneficiary. Facility
 * flags the owner writes, so every read is checked. Drinks change once
 * per bastion turn; books are picked once, more when the room is Vast;
 * the trainer counts as recorded with the Empower order. A GM changes
 * any of them at any time.
 */
export const TRAINERS = ["battle", "skills", "unarmed", "weapon"] as const;
export type Trainer = (typeof TRAINERS)[number];

export const DRINKS = [
  "burden",
  "spider",
  "moonlight",
  "positive",
  "sterner",
] as const;
export type Drink = (typeof DRINKS)[number];

export const BOOKS = [
  "arcana",
  "history",
  "investigation",
  "nature",
  "religion",
] as const;
export type Book = (typeof BOOKS)[number];

export interface DrinksOnTap {
  readonly value: readonly Drink[];
  /** The GM's turn count when they were last set. */
  readonly turn: number;
}

const VAST = "vast";
const MAX_TURN = 1_000_000;

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === "string" && (list as readonly string[]).includes(value);

export const isTrainer = oneOf(TRAINERS);
export const isDrink = oneOf(DRINKS);
export const isBook = oneOf(BOOKS);

export function drinkSlots(size: string): number {
  return size === VAST ? 2 : 1;
}

export function bookSlots(size: string): number {
  return size === VAST ? 3 : 1;
}

export function readTrainer(raw: unknown): Trainer | undefined {
  return isTrainer(raw) ? raw : undefined;
}

const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]{1,64}$/;

/** The Sanctum's "Rites for": a world actor's uuid (M6 part 3). */
export function readBeneficiary(raw: unknown): string | undefined {
  return typeof raw === "string" && WORLD_ACTOR.test(raw) ? raw : undefined;
}

/** Distinct known entries, in order, at most `max`. */
function distinct<T extends string>(
  raw: readonly unknown[],
  test: (value: unknown) => value is T,
  max: number,
): readonly T[] {
  const kept: T[] = [];
  for (const value of raw.slice(0, 20))
    if (test(value) && !kept.includes(value) && kept.length < max)
      kept.push(value);
  return Object.freeze(kept);
}

export function readDrinks(
  raw: unknown,
  size: string,
): DrinksOnTap | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { value, turn } = raw as Record<string, unknown>;
  if (!Array.isArray(value) || !Number.isSafeInteger(turn)) return undefined;
  if ((turn as number) < 0 || (turn as number) > MAX_TURN) return undefined;
  const drinks = distinct(value as unknown[], isDrink, drinkSlots(size));
  return drinks.length > 0
    ? { value: drinks, turn: turn as number }
    : undefined;
}

export function readBooks(raw: unknown, size: string): readonly Book[] {
  return Array.isArray(raw)
    ? distinct(raw as unknown[], isBook, bookSlots(size))
    : [];
}

/** The owner changes the drinks once a turn; a GM at any time. */
export function canChangeDrinks(
  stored: DrinksOnTap | undefined,
  turnNow: number,
  isGM: boolean,
): boolean {
  return isGM || stored?.turn !== turnNow;
}

/**
 * Books fit the room's slots; the owner only adds to those picked, while
 * slots are free; a GM may change them.
 */
export function canSaveBooks(
  stored: readonly Book[],
  next: readonly Book[],
  size: string,
  isGM: boolean,
): boolean {
  const slots = bookSlots(size);
  if (next.length === 0 || next.length > slots) return false;
  if (new Set(next).size !== next.length) return false;
  if (isGM) return true;
  return stored.length < slots && stored.every((book) => next.includes(book));
}

/** The different drinks the GM's client poured at a Pub in a turn. */
export interface Poured {
  readonly turn: number;
  readonly drinks: readonly Drink[];
}

export function readPoured(raw: unknown): Poured | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { turn, drinks } = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(turn) || (turn as number) < 0) return undefined;
  if ((turn as number) > MAX_TURN || !Array.isArray(drinks)) return undefined;
  return {
    turn: turn as number,
    drinks: distinct(drinks as unknown[], isDrink, DRINKS.length),
  };
}

/**
 * A Pub pours as many pints as asked, but no more different drinks in a
 * turn than it has on tap, whatever the owner wrote on the room.
 */
export function pourFits(
  poured: Poured | undefined,
  turn: number,
  drink: Drink,
  slots: number,
): boolean {
  if (poured?.turn !== turn) return true;
  return poured.drinks.includes(drink) || poured.drinks.length < slots;
}

export function afterPour(
  poured: Poured | undefined,
  turn: number,
  drink: Drink,
): Poured {
  if (poured?.turn !== turn) return { turn, drinks: [drink] };
  return poured.drinks.includes(drink)
    ? poured
    : { turn, drinks: [...poured.drinks, drink] };
}
