/**
 * The Red Wizard Necropolis's undead defenders coming back
 * (docs/PLAN-FAERUN-ROOMS.md 3.5): each of the module's undead defenders
 * destroyed rises again 14 days later, if its room is open and has a
 * free place then. Kept on the bastion actor as the days left for each,
 * by facility id, so read with limits.
 */

export const RETURN_DAYS = 14;
/** A Necropolis holds eight defenders; more waiting is a forged record. */
export const MAX_RETURNS = 8;
const MAX_ROOMS = 16;

/** Days left for each undead defender coming back, by facility id. */
export type Returns = Readonly<Record<string, readonly number[]>>;

/** Foundry's random ids: sixteen letters and digits. */
const FACILITY_ID = /^[A-Za-z0-9]{16}$/;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDays = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= RETURN_DAYS;

/** Stored returns, checked; anything malformed is dropped. */
export function readReturns(raw: unknown): Returns {
  if (!isRecord(raw)) return {};
  const rooms = Object.entries(raw)
    .flatMap(([id, value]) => {
      const days = Array.isArray(value)
        ? value.filter(isDays).slice(0, MAX_RETURNS)
        : [];
      return FACILITY_ID.test(id) && days.length > 0
        ? [[id, days] as const]
        : [];
    })
    .slice(0, MAX_ROOMS);
  return Object.fromEntries(rooms);
}

/**
 * A room's returns once `count` more of its undead were destroyed, or,
 * with `days`, failed to rise and try again then.
 */
export function addReturns(
  returns: Returns,
  facilityId: string,
  count: number,
  days = RETURN_DAYS,
): readonly number[] {
  const added = Array.from({ length: count }, () => days);
  return [...(returns[facilityId] ?? []), ...added].slice(0, MAX_RETURNS);
}

export interface PassedReturns {
  /** Days left after the advance, by room; rooms with none left are out. */
  readonly kept: Returns;
  /** How many undead are due back, by room. */
  readonly due: Readonly<Record<string, number>>;
}

/** Returns after `days` whole days; those with none left are due. */
export function passReturnDays(returns: Returns, days: number): PassedReturns {
  const whole = Number.isFinite(days) ? Math.floor(days) : 0;
  if (whole <= 0) return { kept: returns, due: {} };
  const after = Object.entries(returns).map(
    ([id, list]) => [id, list.map((d) => d - whole)] as const,
  );
  const kept = after
    .map(([id, list]) => [id, list.filter((d) => d > 0)] as const)
    .filter(([, list]) => list.length > 0);
  const due = after
    .map(([id, list]) => [id, list.filter((d) => d <= 0).length] as const)
    .filter(([, count]) => count > 0);
  return { kept: Object.fromEntries(kept), due: Object.fromEntries(due) };
}

/** How many of those due take a place again: none while the room is shut. */
export function rejoining(
  due: number,
  room: { readonly open: boolean; readonly free: number },
): number {
  return room.open ? Math.min(due, Math.max(0, room.free)) : 0;
}
