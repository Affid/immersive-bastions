/**
 * Staff the adoption wizard linked (docs/PLAN.md 8.10): actors the GM
 * placed by hand that the module now treats as its own, but never
 * deletes. The bastion actor, which only GMs write, keeps each one's
 * ownership from before, so letting it go puts that back whole.
 */

/** Foundry's ownership levels, from "inherit" to Owner. */
const MIN_LEVEL = -1;
const MAX_LEVEL = 3;
const MAX_USERS = 64;
export const MAX_ADOPTED = 128;

const USER = /^(default|[A-Za-z0-9]{16})$/;
const ID = /^[A-Za-z0-9]{1,64}$/;

export type Ownership = Readonly<Record<string, number>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isLevel = (value: unknown): boolean =>
  Number.isInteger(value) &&
  (value as number) >= MIN_LEVEL &&
  (value as number) <= MAX_LEVEL;

/** An ownership object, whole or not at all. */
export function readOwnership(raw: unknown): Ownership | undefined {
  if (!isRecord(raw)) return undefined;
  const entries = Object.entries(raw);
  if (entries.length > MAX_USERS) return undefined;
  const fine = entries.every(
    ([user, level]) => USER.test(user) && isLevel(level),
  );
  return fine
    ? Object.freeze(Object.fromEntries(entries) as Ownership)
    : undefined;
}

/** The linked actors, by id, with their ownership from before. */
export function readAdoptedStaff(raw: unknown): ReadonlyMap<string, Ownership> {
  if (!isRecord(raw)) return new Map();
  const read = Object.entries(raw).flatMap(([id, value]) => {
    if (!ID.test(id) || !isRecord(value)) return [];
    const ownership = readOwnership(value.ownership);
    return ownership ? [[id, ownership] as const] : [];
  });
  return new Map(read.slice(0, MAX_ADOPTED));
}

const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]{1,64}$/;

/**
 * The actors in a bastion's slots when the module first met it (dnd5e
 * placed them); the wizard suggests linking only these, since a player
 * can write any actor into their own facility's slots afterwards.
 */
export function readMetStaff(raw: unknown): ReadonlySet<string> {
  if (!Array.isArray(raw)) return new Set();
  const kept = (raw as unknown[]).filter(
    (u): u is string => typeof u === "string" && WORLD_ACTOR.test(u),
  );
  return new Set(kept.slice(0, MAX_ADOPTED));
}

/** What to record of the slots at a first meeting: world actors, once each. */
export function metStaffOf(uuids: readonly string[]): readonly string[] {
  return [...readMetStaff([...new Set(uuids)])];
}
