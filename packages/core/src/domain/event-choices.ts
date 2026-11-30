import { isEventKind, takesEffect, type EventKind } from "./events.ts";

/**
 * Bastion Events that wait for the owner's answer (docs/PLAN.md 8.7): an
 * open choice on the bastion actor, which only the GM's client writes.
 * Each lasts until the end of the next bastion turn, then lapses (a
 * Magical Discovery waits until picked). A `held` event waits for a GM's
 * Apply or Dismiss, and applies when it lapses.
 */
export type ChoiceKind =
  "opportunity" | "aid" | "discovery" | "peace" | "bribe" | "held";

export interface EventChoice {
  readonly id: string;
  readonly kind: ChoiceKind;
  /** The GM's turn count when it was made. */
  readonly turn: number;
  /** The ledger entry an opportunity or a bribe is paid through. */
  readonly ledgerId?: string;
  /** The room whose hireling a bribe keeps. */
  readonly facilityId?: string;
  /** Inner Peace's two draws; the first applies when nobody picks. */
  readonly events?: readonly [EventKind, EventKind];
  /** Request for Aid: the defenders the bastion had when it was rolled. */
  readonly defenders?: number;
  /** A held event: the one that applies on a GM's Apply. */
  readonly event?: EventKind;
}

/** Keyed by choice id, as stored in the bastion actor's flags. */
export type EventChoices = Readonly<Record<string, EventChoice>>;

/** At most this many open at once; more are left unread or refused. */
export const MAX_CHOICES = 20;

const KINDS: readonly ChoiceKind[] = [
  "opportunity",
  "aid",
  "discovery",
  "peace",
  "bribe",
  "held",
];

/** Only a GM answers a held event; the owner answers the rest. */
export function gmAnswers(kind: ChoiceKind): boolean {
  return kind === "held";
}

/** A Magical Discovery waits until picked; every other choice lapses. */
const NEVER_LAPSES: ReadonlySet<ChoiceKind> = new Set(["discovery"]);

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

const heldEvent = (value: unknown): value is EventKind =>
  isEventKind(value) && takesEffect(value);

function hasWhatItNeeds(kind: ChoiceKind, v: Record<string, unknown>): boolean {
  if (kind === "opportunity") return isId(v.ledgerId);
  if (kind === "bribe") return isId(v.ledgerId) && isId(v.facilityId);
  if (kind === "peace") return readEvents(v.events) !== undefined;
  if (kind === "held") return heldEvent(v.event);
  if (kind === "aid")
    return (
      v.defenders === undefined ||
      (Number.isInteger(v.defenders) && (v.defenders as number) >= 1)
    );
  return true;
}

function readChoice(key: string, v: unknown): EventChoice | undefined {
  if (!isRecord(v) || v.id !== key || !isId(key)) return undefined;
  const kind = v.kind as ChoiceKind;
  const ok =
    KINDS.includes(kind) &&
    Number.isInteger(v.turn) &&
    (v.turn as number) >= 0 &&
    optionalId(v.ledgerId) &&
    optionalId(v.facilityId) &&
    hasWhatItNeeds(kind, v);
  if (!ok) return undefined;
  const events = readEvents(v.events);
  return Object.freeze({
    id: key,
    kind,
    turn: v.turn as number,
    ...(isId(v.ledgerId) ? { ledgerId: v.ledgerId } : {}),
    ...(isId(v.facilityId) ? { facilityId: v.facilityId } : {}),
    ...(kind === "peace" && events ? { events } : {}),
    ...(kind === "aid" && typeof v.defenders === "number"
      ? { defenders: v.defenders }
      : {}),
    ...(kind === "held" && heldEvent(v.event) ? { event: v.event } : {}),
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
    .filter((c) => c.turn < turn && !NEVER_LAPSES.has(c.kind))
    .sort(byTurn);
}

/** The open choice with this id; nothing for a name every object has. */
export function choiceOf(
  choices: EventChoices,
  id: string,
): EventChoice | undefined {
  return Object.hasOwn(choices, id) ? choices[id] : undefined;
}
