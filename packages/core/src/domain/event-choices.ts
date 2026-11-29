import { isEventKind, type EventKind } from "./events.ts";

/**
 * Bastion Events that wait for the owner's answer (docs/PLAN.md 8.7): an
 * open choice on the bastion actor, which only the GM's client writes.
 * Each lasts until the end of the next bastion turn, then lapses (a
 * Magical Discovery waits until picked).
 */
export type ChoiceKind =
  "opportunity" | "aid" | "discovery" | "peace" | "bribe";

export interface EventChoice {
  readonly id: string;
  readonly kind: ChoiceKind;
  /** The GM's turn count when it was made. */
  readonly turn: number;
  /** The event card that offers it. */
  readonly messageId?: string;
  /** The ledger entry an opportunity or a bribe is paid through. */
  readonly ledgerId?: string;
  /** The room whose hireling a bribe keeps. */
  readonly facilityId?: string;
  /** Inner Peace's two draws; the first applies when nobody picks. */
  readonly events?: readonly [EventKind, EventKind];
}

/** Keyed by choice id, as stored in the bastion actor's flags. */
export type EventChoices = Readonly<Record<string, EventChoice>>;

/** At most this many open at once; more are left unread or refused. */
export const MAX_CHOICES = 20;

/** What a choice left unanswered comes to at its deadline. */
export type Lapse = "decline" | "first" | "arrest";

const KINDS: readonly ChoiceKind[] = [
  "opportunity",
  "aid",
  "discovery",
  "peace",
  "bribe",
];

const LAPSES: Readonly<Record<ChoiceKind, Lapse | undefined>> = {
  opportunity: "decline",
  aid: "decline",
  discovery: undefined,
  peace: "first",
  bribe: "arrest",
};

const ID = /^[A-Za-z0-9]{1,64}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

const optionalId = (value: unknown): boolean =>
  value === undefined || isId(value);

function readEvents(
  value: unknown,
): readonly [EventKind, EventKind] | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const [a, b] = value as unknown[];
  return isEventKind(a) && isEventKind(b) ? Object.freeze([a, b]) : undefined;
}

function hasWhatItNeeds(kind: ChoiceKind, v: Record<string, unknown>): boolean {
  if (kind === "opportunity") return isId(v.ledgerId);
  if (kind === "bribe") return isId(v.ledgerId) && isId(v.facilityId);
  if (kind === "peace") return readEvents(v.events) !== undefined;
  return true;
}

function readChoice(key: string, v: unknown): EventChoice | undefined {
  if (!isRecord(v) || v.id !== key || !isId(key)) return undefined;
  const kind = v.kind as ChoiceKind;
  const ok =
    KINDS.includes(kind) &&
    Number.isInteger(v.turn) &&
    (v.turn as number) >= 0 &&
    optionalId(v.messageId) &&
    optionalId(v.ledgerId) &&
    optionalId(v.facilityId) &&
    hasWhatItNeeds(kind, v);
  if (!ok) return undefined;
  const events = readEvents(v.events);
  return Object.freeze({
    id: key,
    kind,
    turn: v.turn as number,
    ...(isId(v.messageId) ? { messageId: v.messageId } : {}),
    ...(isId(v.ledgerId) ? { ledgerId: v.ledgerId } : {}),
    ...(isId(v.facilityId) ? { facilityId: v.facilityId } : {}),
    ...(kind === "peace" && events ? { events } : {}),
  });
}

/** The open choices in a flag's value; malformed ones are left out. */
export function readChoices(raw: unknown): EventChoices {
  if (!isRecord(raw)) return Object.freeze({});
  const read: [string, EventChoice][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (read.length >= MAX_CHOICES) break;
    const choice = readChoice(key, value);
    if (choice) read.push([key, choice]);
  }
  return Object.freeze(Object.fromEntries(read));
}

export function addChoice(
  choices: EventChoices,
  choice: EventChoice,
): EventChoices {
  if (choices[choice.id]) throw new Error(`Event choice "${choice.id}" exists`);
  if (Object.keys(choices).length >= MAX_CHOICES)
    throw new Error("Too many open event choices");
  return Object.freeze({ ...choices, [choice.id]: Object.freeze(choice) });
}

const byTurn = (a: EventChoice, b: EventChoice): number => a.turn - b.turn;

/**
 * The choices whose deadline comes as turn `turn` ends: those made in an
 * earlier turn, oldest first. A Magical Discovery never lapses.
 */
export function dueChoices(
  choices: EventChoices,
  turn: number,
): readonly EventChoice[] {
  return Object.values(choices)
    .filter((c) => c.turn < turn && LAPSES[c.kind] !== undefined)
    .sort(byTurn);
}

/** The choices made in turn `turn` or later, oldest first (a run's week). */
export function choicesSince(
  choices: EventChoices,
  turn: number,
): readonly EventChoice[] {
  return Object.values(choices)
    .filter((c) => c.turn >= turn)
    .sort(byTurn);
}

/** What an unanswered choice comes to; undefined: it never lapses. */
export function lapseOf(kind: ChoiceKind): Lapse | undefined {
  return LAPSES[kind];
}
