/**
 * The Teleportation Circle's visiting caster (docs/PLAN.md, 8.6): the
 * roll that brings one, the days the visit lasts, the spells the caster
 * may cast for the owner and what their components cost. Visits live on
 * the bastion actor, which owners can write, so they are read with limits.
 */

export const TELEPORTATION_CIRCLE = "teleportationCircle";
export const VISIT_DAYS = 14;
/** The item's own die: even, a caster comes. */
export const CIRCLE_ROLL = "1d2";
export const MAX_VISITS = 16;
const LOW_CAP = 4;
const HIGH_CAP = 8;
const HIGH_CAP_LEVEL = 17;
/** No component costs more than this, whatever its text says. */
export const MAX_COMPONENT_GP = 1_000_000;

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

export interface PassedVisits {
  readonly kept: Visits;
  /** Facility ids whose visit ran out. */
  readonly ended: readonly string[];
}

/** Visits after `days` whole days; those with none left end. */
export function passVisitDays(visits: Visits, days: number): PassedVisits {
  const whole = Number.isFinite(days) ? Math.floor(days) : 0;
  if (whole <= 0) return { kept: visits, ended: [] };
  const after = Object.entries(visits).map(
    ([id, visit]) => [id, visit.daysLeft - whole] as const,
  );
  return {
    kept: Object.fromEntries(
      after
        .filter(([, left]) => left > 0)
        .map(([id, left]) => [id, { daysLeft: left }]),
    ),
    ended: after.filter(([, left]) => left <= 0).map(([id]) => id),
  };
}

export function circleCasterCame(total: number): boolean {
  return Number.isInteger(total) && total % 2 === 0;
}

/** The highest spell level the caster casts for an owner of this level. */
export function spellLevelCap(ownerLevel: number): number {
  return ownerLevel >= HIGH_CAP_LEVEL ? HIGH_CAP : LOW_CAP;
}

/** Long component texts are cut before they are searched. */
const MAX_TEXT = 2000;
/** The first gold amount: "300 gp", "1,000+ GP", "1500gp". */
const GOLD = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(?:\+\s*)?gp\b/i;

const toGp = (value: number): number =>
  Math.round(Math.min(value, MAX_COMPONENT_GP) * 100) / 100;

function goldInText(text: unknown): number {
  if (typeof text !== "string") return 0;
  const match = GOLD.exec(text.slice(0, MAX_TEXT));
  if (!match) return 0;
  const amount = Number(
    `${(match[1] ?? "").replaceAll(",", "")}${match[2] ?? ""}`,
  );
  return Number.isFinite(amount) ? toGp(amount) : 0;
}

/**
 * What a spell's costly components cost, in gp, from dnd5e's
 * `system.materials`: its `cost` when set, else the first gold amount in
 * its text (most spells give it only there), else nothing.
 */
export function componentCostGp(materials: unknown): number {
  if (!isRecord(materials)) return 0;
  const { cost, value } = materials;
  if (typeof cost === "number" && Number.isFinite(cost) && cost > 0)
    return toGp(cost);
  return goldInText(value);
}

export type CircleRefusal = "not-spell" | "level" | "list";

export interface CircleSpell {
  readonly type: unknown;
  readonly level: unknown;
}

/**
 * Why the caster won't cast this, if they won't. `onList` is undefined
 * when the world has no Wizard list, so only the level is checked.
 */
export function checkCircleSpell(
  spell: CircleSpell,
  ownerLevel: number,
  onList: boolean | undefined,
): CircleRefusal | undefined {
  if (spell.type !== "spell") return "not-spell";
  const { level } = spell;
  const capped =
    typeof level === "number" &&
    Number.isInteger(level) &&
    level >= 0 &&
    level <= spellLevelCap(ownerLevel);
  if (!capped) return "level";
  return onList === false ? "list" : undefined;
}
