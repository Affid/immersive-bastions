import { MUSEUM_ORIGINS, type MuseumOrigin } from "./khorvaire-charms.ts";

/**
 * The Museum's treasures and their study (docs/PLAN-KHORVAIRE-ROOMS.md
 * 4.8). A treasure of one origin, two of different origins when Vast,
 * picked once by the owner (a GM may change them), kept on the facility.
 * The owner's study of one treasure, 7 days counted before each advance,
 * kept on the bastion actor, which only the GM's client writes; once
 * studied, its charm waits for the owner's next long rest at the
 * bastion. Every read is checked.
 */
export const STUDY_DAYS = 7;

export interface Study {
  readonly facilityId: string;
  readonly origin: MuseumOrigin;
  /** Days of study so far; at 7 the treasure is studied. */
  readonly days: number;
  /** World time when it began. */
  readonly startedAt: number;
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const VAST = "vast";

export function isMuseumOrigin(value: unknown): value is MuseumOrigin {
  return (
    typeof value === "string" &&
    (MUSEUM_ORIGINS as readonly string[]).includes(value)
  );
}

export function originSlots(size: string): number {
  return size === VAST ? 2 : 1;
}

/** Different known origins, in order, as many as the room holds. */
export function readOrigins(
  raw: unknown,
  size: string,
): readonly MuseumOrigin[] {
  if (!Array.isArray(raw)) return [];
  const known = (raw as unknown[]).slice(0, 20).filter(isMuseumOrigin);
  return Object.freeze([...new Set(known)].slice(0, originSlots(size)));
}

/**
 * Origins fit the room's places, each once; the owner only adds to those
 * picked, while a place is free; a GM may change them (the books' rule).
 */
export function canSaveOrigins(
  stored: readonly MuseumOrigin[],
  next: readonly MuseumOrigin[],
  size: string,
  isGM: boolean,
): boolean {
  const slots = originSlots(size);
  if (next.length === 0 || next.length > slots) return false;
  if (new Set(next).size !== next.length) return false;
  if (isGM) return true;
  return stored.length < slots && stored.every((o) => next.includes(o));
}

export function readStudy(raw: unknown): Study | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { facilityId, origin, days, startedAt } = raw as Readonly<
    Record<string, unknown>
  >;
  if (typeof facilityId !== "string" || !ID.test(facilityId)) return undefined;
  if (!isMuseumOrigin(origin)) return undefined;
  if (!Number.isSafeInteger(days)) return undefined;
  if ((days as number) < 0 || (days as number) > STUDY_DAYS) return undefined;
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt))
    return undefined;
  return { facilityId, origin, days: days as number, startedAt };
}

export function isStudied(study: Study): boolean {
  return study.days >= STUDY_DAYS;
}

/** The whole days of an advance added, up to 7. */
export function studyFor(study: Study, days: number): Study {
  if (!Number.isFinite(days) || days <= 0) return study;
  return {
    ...study,
    days: Math.min(STUDY_DAYS, study.days + Math.floor(days)),
  };
}
