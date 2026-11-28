/**
 * Reading the Teleportation Circle's visits (docs/PLAN.md, 8.6): the part
 * of `visit.ts` the entry needs, apart so the rest of the rules stay in the
 * chunks that use them. Visits live on the bastion actor, so they are read
 * with limits.
 */

export const TELEPORTATION_CIRCLE = "teleportationCircle";
export const VISIT_DAYS = 14;
export const MAX_VISITS = 16;

export interface Visit {
  readonly daysLeft: number;
}

/** By facility id. */
export type Visits = Readonly<Record<string, Visit>>;

/** Foundry's random ids: sixteen letters and digits. */
const FACILITY_ID = /^[A-Za-z0-9]{16}$/;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDaysLeft = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= VISIT_DAYS;

/** Stored visits, checked; anything malformed is dropped. */
export function readVisits(raw: unknown): Visits {
  if (!isRecord(raw)) return {};
  const visits = Object.entries(raw)
    .flatMap(([id, value]) => {
      const daysLeft = isRecord(value) ? value.daysLeft : undefined;
      return FACILITY_ID.test(id) && isDaysLeft(daysLeft)
        ? [[id, { daysLeft }] as const]
        : [];
    })
    .slice(0, MAX_VISITS);
  return Object.fromEntries(visits);
}
