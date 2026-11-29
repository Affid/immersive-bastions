import { isActorUuid } from "./gifts.ts";
import {
  isChoiceId,
  MAX_ROOM_CHOICES,
  readRoomChoices,
  type RoomChoices,
} from "./room-choices.ts";

/**
 * The Theater's Empower, a Theatrical Event (docs/PLAN.md 8.6, M6 part
 * 3): 14 days of rehearsal; then the owner or the GM ticks who
 * contributed and types how many of their DC 15 Performance checks
 * succeeded. More successes than failures give the owner and each
 * contributor a Theater die. Unanswered, the choice lapses at the next
 * turn's end.
 */
export { THEATER } from "./rest-rooms.ts";
export { REHEARSAL_DAYS } from "./order-cost.ts";
export const MAX_THEATER = MAX_ROOM_CHOICES;
/** More than any party; a longer list is a forged request. */
export const MAX_CONTRIBUTORS = 12;

const D8_LEVEL = 13;
const D10_LEVEL = 17;

export type TheaterFaces = 6 | 8 | 10;

/** The die's size by the owner's level. */
export function theaterDie(ownerLevel: number): TheaterFaces {
  if (ownerLevel >= D10_LEVEL) return 10;
  if (ownerLevel >= D8_LEVEL) return 8;
  return 6;
}

export function performanceWins(
  contributors: number,
  successes: number,
): boolean {
  return successes > contributors - successes;
}

/** Who gets a die: the owner, then each contributor, once each. */
export function dieHolders(
  ownerUuid: string,
  contributors: readonly string[],
): readonly string[] {
  return [...new Set([ownerUuid, ...contributors])];
}

export function readTheaterChoices(raw: unknown): RoomChoices {
  return readRoomChoices(raw, MAX_THEATER);
}

export interface TheaterAnswer {
  readonly characterUuid: string;
  readonly choiceId: string;
  readonly contributors: readonly string[];
  readonly successes: number;
}

function readContributors(raw: unknown): readonly string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list: readonly unknown[] = raw;
  if (list.length === 0 || list.length > MAX_CONTRIBUTORS) return undefined;
  if (!list.every(isActorUuid)) return undefined;
  return [...new Set(list)];
}

/** The owner's answer, as sent; undefined when it doesn't read. */
export function readTheaterAnswer(raw: unknown): TheaterAnswer | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Readonly<Record<string, unknown>>;
  const { characterUuid, choiceId, successes } = p;
  if (!isActorUuid(characterUuid) || !isChoiceId(choiceId)) return undefined;
  const contributors = readContributors(p.contributors);
  if (!contributors || !Number.isSafeInteger(successes)) return undefined;
  const count = successes as number;
  if (count < 0 || count > contributors.length) return undefined;
  return { characterUuid, choiceId, contributors, successes: count };
}
