import { ABILITIES, type Ability } from "./benefits.ts";

/**
 * Fortify Self (docs/PLAN.md 8.6, M6 part 2): the owner meditates in the
 * Meditation Chamber for 7 days, counted before each advance; then two
 * different saves, rolled on a d6, get advantage. Kept on the bastion
 * actor, which only the GM's client writes.
 */
export interface Meditation {
  readonly facilityId: string;
  readonly days: number;
  /** World time when it began. */
  readonly startedAt: number;
}

export const MEDITATION_DAYS = 7;
const ID = /^[A-Za-z0-9]{1,64}$/;

/** The first two different faces of the d6, filled in when they run out. */
export function pickSaves(
  faces: readonly number[],
): readonly [Ability, Ability] {
  const picked: Ability[] = [];
  for (const face of faces) {
    const ability = Number.isInteger(face) ? ABILITIES[face - 1] : undefined;
    if (ability && !picked.includes(ability)) picked.push(ability);
    if (picked.length === 2) break;
  }
  for (const ability of ABILITIES)
    if (picked.length < 2 && !picked.includes(ability)) picked.push(ability);
  return [picked[0] ?? "str", picked[1] ?? "dex"];
}

export type MeditationStep =
  | { readonly kind: "going"; readonly meditation: Meditation }
  | { readonly kind: "done" };

/** The days of an advance added; done at seven. */
export function meditate(meditation: Meditation, days: number): MeditationStep {
  if (!Number.isFinite(days) || days <= 0) return { kind: "going", meditation };
  const total = meditation.days + Math.floor(days);
  return total >= MEDITATION_DAYS
    ? { kind: "done" }
    : { kind: "going", meditation: { ...meditation, days: total } };
}

export function readMeditation(raw: unknown): Meditation | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { facilityId, days, startedAt } = raw as Record<string, unknown>;
  if (typeof facilityId !== "string" || !ID.test(facilityId)) return undefined;
  if (!Number.isSafeInteger(days) || (days as number) < 0) return undefined;
  if ((days as number) >= MEDITATION_DAYS) return undefined;
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt))
    return undefined;
  return { facilityId, days: days as number, startedAt };
}
