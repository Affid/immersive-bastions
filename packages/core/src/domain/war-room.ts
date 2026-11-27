/**
 * The War Room's troops (docs/PLAN.md, 8.4): lieutenants, who are its
 * hirelings, and one army of soldiers with a headcount and upkeep.
 */

export const WAR_ROOM = "warRoom";
export const LIEUTENANTS_AT_START = 2;
export const MAX_LIEUTENANTS = 10;
export const GUARDS_PER_LIEUTENANT = 100;
export const MOUNTED_PER_LIEUTENANT = 20;
/** Each guard and each horse eats 1 gp a day. */
export const UPKEEP_GP_PER_HEAD = 1;
/** The most soldiers ten lieutenants can muster. */
export const MAX_SOLDIERS = MAX_LIEUTENANTS * GUARDS_PER_LIEUTENANT;

export interface Army {
  readonly actorId: string;
  readonly guards: number;
  readonly horses: number;
}

export type TroopRefusal = "lieutenants" | "noLieutenants" | "army" | "count";

/** How many soldiers the lieutenants can muster in one order. */
export function soldierCap(lieutenants: number, mounted: boolean): number {
  const leaders = Math.min(Math.max(0, lieutenants), MAX_LIEUTENANTS);
  return leaders * (mounted ? MOUNTED_PER_LIEUTENANT : GUARDS_PER_LIEUTENANT);
}

/** Why another lieutenant can't join, if it can't. */
export function checkLieutenant(lieutenants: number): TroopRefusal | undefined {
  return lieutenants >= MAX_LIEUTENANTS ? "lieutenants" : undefined;
}

export interface SoldierRequest {
  readonly lieutenants: number;
  readonly hasArmy: boolean;
  readonly count: number;
  readonly mounted: boolean;
}

/** Why soldiers can't be mustered, if they can't. */
export function checkSoldiers(
  request: SoldierRequest,
): TroopRefusal | undefined {
  if (request.lieutenants <= 0) return "noLieutenants";
  if (request.hasArmy) return "army";
  const cap = soldierCap(request.lieutenants, request.mounted);
  const whole = Number.isInteger(request.count);
  return whole && request.count >= 1 && request.count <= cap
    ? undefined
    : "count";
}

/** The army's food for `days` days, in gold pieces. */
export function upkeepGp(
  days: number,
  army: Pick<Army, "guards" | "horses">,
): number {
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.floor(days) * (army.guards + army.horses) * UPKEEP_GP_PER_HEAD;
}

const headcount = (value: unknown, max: number): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= max;

/** A stored army, checked: owners can write the flag it lives in. */
export function readArmy(raw: unknown): Army | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return undefined;
  const { actorId, guards, horses } = raw as Record<string, unknown>;
  if (typeof actorId !== "string" || !/^[A-Za-z0-9]{1,64}$/.test(actorId))
    return undefined;
  if (!headcount(guards, MAX_SOLDIERS) || !headcount(horses, guards))
    return undefined;
  return { actorId, guards, horses };
}
