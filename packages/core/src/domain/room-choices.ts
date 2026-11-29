import { cleanText } from "./research.ts";

/**
 * A choice a finished order leaves on the bastion actor for the owner or
 * the GM to answer (docs/PLAN.md 8.6): the Observatory's charm, the
 * Theater's contributors. Only the GM's client writes them, but every
 * read is checked like any flag.
 */
export interface RoomChoice {
  readonly id: string;
  readonly facilityId: string;
  /** The room's name when it was made. */
  readonly room: string;
  /** The GM's turn count when it was made. */
  readonly turn: number;
}

export type RoomChoices = Readonly<Record<string, RoomChoice>>;

/** At most this many waiting choices of one kind per bastion. */
export const MAX_ROOM_CHOICES = 20;

const MAX_ROOM = 100;
const MAX_TURN = 1_000_000;
const ID = /^[A-Za-z0-9]{1,64}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isChoiceId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

function readRoomChoice(raw: unknown): RoomChoice | undefined {
  if (!isRecord(raw) || !isChoiceId(raw.id) || !isChoiceId(raw.facilityId))
    return undefined;
  const { room, turn } = raw;
  if (typeof room !== "string" || room.length > MAX_ROOM * 4) return undefined;
  if (!Number.isSafeInteger(turn)) return undefined;
  if ((turn as number) < 0 || (turn as number) > MAX_TURN) return undefined;
  return {
    id: raw.id,
    facilityId: raw.facilityId,
    room: cleanText(room, MAX_ROOM),
    turn: turn as number,
  };
}

/** Well-formed choices keyed by their own id, at most `max`. */
export function readRoomChoices(raw: unknown, max: number): RoomChoices {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw)
    .slice(0, max)
    .flatMap(([key, value]) => {
      const choice = readRoomChoice(value);
      return choice?.id === key ? [[key, choice] as const] : [];
    });
  return Object.freeze(Object.fromEntries(entries));
}

export function choiceOf(
  choices: RoomChoices,
  id: string,
): RoomChoice | undefined {
  return Object.hasOwn(choices, id) ? choices[id] : undefined;
}

/** Choices made in an earlier turn, which lapse at this turn's end. */
export function dueChoices(
  choices: RoomChoices,
  turnNow: number,
): readonly RoomChoice[] {
  return Object.values(choices).filter((c) => c.turn < turnNow);
}
