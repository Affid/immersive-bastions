import { isEventKind, type EventKind } from "./events.ts";

/**
 * What a bastion turn did, read from its turn log entry with limits
 * (docs/PLAN.md 7.1), without the undo record. The History tab reads
 * the log through this file alone, so the Bastion window's chunk never
 * reaches the undo reader (`turn-log.ts` adds it).
 */

/** The flag on the bastion actor that holds the log. */
export const TURN_LOG_FLAG = "turnLog";

/**
 * The flag on the bastion actor that holds what the days of this bastion
 * turn did before its end (calendar mode); the turn's end takes it in.
 */
export const TURN_DAYS_FLAG = "turnDays";

export type TurnLogMode = "orders" | "maintain" | "undecided";

export type NoUndo = "big" | "late" | "mixed" | "unreadable";

const NO_UNDO: readonly NoUndo[] = ["big", "late", "mixed", "unreadable"];

export interface CompletedLine {
  readonly facilityId: string;
  readonly name: string;
  readonly order: string;
}

export interface DeliveredLine {
  readonly name: string;
  readonly quantity: number;
}

export interface TurnFacts {
  readonly turn: number;
  /** World time, in seconds. */
  readonly at: number;
  /** The days it moved facilities along; 0 in calendar mode. */
  readonly days: number;
  readonly mode: TurnLogMode;
  readonly event?: EventKind;
  /** The event waits for a GM's Apply or Dismiss. */
  readonly held?: boolean;
  readonly completed: readonly CompletedLine[];
  readonly delivered: readonly DeliveredLine[];
  /** Gold into and out of the purse and the character, in gp. */
  readonly gold: { readonly in: number; readonly out: number };
  /** A turn's end that moved no days, with its days' lines in. */
  readonly withDays?: boolean;
  /**
   * Why there is no undo record: too big, the turn never settled,
   * something else was deleted while it ran, or it changed something the
   * undo may not write back.
   */
  readonly noUndo?: NoUndo;
}

/** What a bastion turn's days did before its end. */
export type TurnDays = Pick<TurnFacts, "completed" | "delivered" | "gold">;

export const MAX_ENTRIES = 20;
export const MAX_LINES = 30;
const MAX_NAME = 100;
const MAX_TEXT_KEY = 64;

const MODES: readonly TurnLogMode[] = ["orders", "maintain", "undecided"];
const ID = /^[A-Za-z0-9]{1,64}$/;
const ORDER = /^[a-z-]{1,32}$/;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const name = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0
    ? value.slice(0, MAX_NAME)
    : undefined;

function readCompleted(v: unknown): CompletedLine | undefined {
  if (!isRecord(v) || typeof v.facilityId !== "string") return undefined;
  const label = name(v.name);
  if (!ID.test(v.facilityId) || !label) return undefined;
  if (typeof v.order !== "string" || !ORDER.test(v.order)) return undefined;
  return Object.freeze({
    facilityId: v.facilityId,
    name: label,
    order: v.order,
  });
}

function readDelivered(v: unknown): DeliveredLine | undefined {
  if (!isRecord(v) || !isCount(v.quantity)) return undefined;
  const label = name(v.name);
  return label
    ? Object.freeze({ name: label, quantity: v.quantity })
    : undefined;
}

function readLines<T>(raw: unknown, read: (v: unknown) => T | undefined): T[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_LINES)
    .map(read)
    .filter((line): line is T => line !== undefined);
}

function readGold(v: unknown): TurnFacts["gold"] | undefined {
  if (!isRecord(v) || !isCount(v.in) || !isCount(v.out)) return undefined;
  return Object.freeze({ in: v.in, out: v.out });
}

/** An entry's facts under its key, or undefined if malformed. */
export function readTurnFacts(key: string, v: unknown): TurnFacts | undefined {
  if (!isRecord(v) || !isCount(v.turn) || String(v.turn) !== key)
    return undefined;
  const gold = readGold(v.gold);
  const mode = v.mode as TurnLogMode;
  const ok =
    gold !== undefined &&
    typeof v.at === "number" &&
    Number.isFinite(v.at) &&
    isCount(v.days) &&
    MODES.includes(mode) &&
    (v.event === undefined || isEventKind(v.event));
  if (!ok) return undefined;
  return Object.freeze({
    turn: v.turn,
    at: v.at as number,
    days: v.days as number,
    mode,
    ...(isEventKind(v.event) ? { event: v.event } : {}),
    ...(v.held === true ? { held: true } : {}),
    ...(v.withDays === true ? { withDays: true } : {}),
    completed: Object.freeze(readLines(v.completed, readCompleted)),
    delivered: Object.freeze(readLines(v.delivered, readDelivered)),
    gold,
    ...(NO_UNDO.includes(v.noUndo as NoUndo)
      ? { noUndo: v.noUndo as NoUndo }
      : {}),
  });
}

const NO_GOLD = Object.freeze({ in: 0, out: 0 });

/** The days' record, read with the log's limits; undefined when empty. */
export function readTurnDays(raw: unknown): TurnDays | undefined {
  if (!isRecord(raw)) return undefined;
  const completed = readLines(raw.completed, readCompleted);
  const delivered = readLines(raw.delivered, readDelivered);
  const gold = readGold(raw.gold) ?? NO_GOLD;
  const empty =
    completed.length + delivered.length === 0 && gold.in + gold.out === 0;
  if (empty) return undefined;
  return Object.freeze({
    completed: Object.freeze(completed),
    delivered: Object.freeze(delivered),
    gold,
  });
}

/**
 * The log in a flag's value, each entry read with `read`: the newest
 * entries, oldest first, malformed ones left out.
 */
export function readLogEntries<T extends { readonly turn: number }>(
  raw: unknown,
  read: (key: string, value: unknown) => T | undefined,
): readonly T[] {
  if (!isRecord(raw)) return Object.freeze([]);
  return Object.freeze(
    Object.entries(raw)
      .filter(([key]) => key.length <= MAX_TEXT_KEY)
      .map(([key, value]) => read(key, value))
      .filter((e): e is T => e !== undefined)
      .sort((a, b) => a.turn - b.turn)
      .slice(-MAX_ENTRIES),
  );
}
