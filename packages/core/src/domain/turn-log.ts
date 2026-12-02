import { isEventKind, type EventKind } from "./events.ts";
import { readUndo, type UndoRecord } from "./turn-undo.ts";

/**
 * The turn log on the bastion actor (docs/PLAN-REVERT.md 3.7): one entry
 * per bastion turn, keyed by the GM's turn count after it, shaped for a
 * History tab, with the undo record on the newest entry only. Only the
 * active GM's client writes it; it is read with limits.
 */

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

export interface TurnLogEntry {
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
  readonly undo?: UndoRecord;
  /**
   * Why there is no undo record: too big, the turn never settled,
   * something else was deleted while it ran, or it changed something the
   * undo may not write back.
   */
  readonly noUndo?: NoUndo;
}

/** Keyed by turn, as stored in the bastion actor's flags. */
export type TurnLog = Readonly<Record<string, TurnLogEntry>>;

export const MAX_ENTRIES = 20;
export const MAX_LINES = 30;
const MAX_NAME = 100;
const MAX_TEXT_KEY = 64;

const MODES: readonly TurnLogMode[] = ["orders", "maintain", "undecided"];
const ID = /^[A-Za-z0-9]{1,64}$/;
const ORDER = /^[a-z-]{1,32}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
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

function readGold(v: unknown): TurnLogEntry["gold"] | undefined {
  if (!isRecord(v) || !isCount(v.in) || !isCount(v.out)) return undefined;
  return Object.freeze({ in: v.in, out: v.out });
}

function readEntry(key: string, v: unknown): TurnLogEntry | undefined {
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
  const undo = readUndo(v.undo);
  return Object.freeze({
    turn: v.turn,
    at: v.at as number,
    days: v.days as number,
    mode,
    ...(isEventKind(v.event) ? { event: v.event } : {}),
    ...(v.held === true ? { held: true } : {}),
    completed: Object.freeze(readLines(v.completed, readCompleted)),
    delivered: Object.freeze(readLines(v.delivered, readDelivered)),
    gold,
    ...(undo ? { undo } : {}),
    ...(NO_UNDO.includes(v.noUndo as NoUndo)
      ? { noUndo: v.noUndo as NoUndo }
      : {}),
  });
}

/** The log in a flag's value: the newest entries, malformed ones left out. */
export function readTurnLog(raw: unknown): TurnLog {
  if (!isRecord(raw)) return Object.freeze({});
  const read = Object.entries(raw)
    .filter(([key]) => key.length <= MAX_TEXT_KEY)
    .map(([key, value]) => readEntry(key, value))
    .filter((e): e is TurnLogEntry => e !== undefined)
    .sort((a, b) => a.turn - b.turn)
    .slice(-MAX_ENTRIES);
  return Object.freeze(
    Object.fromEntries(read.map((e) => [String(e.turn), e])),
  );
}

/** The entry of the latest turn, if any. */
export function newestEntry(log: TurnLog): TurnLogEntry | undefined {
  return Object.values(log).reduce<TurnLogEntry | undefined>(
    (newest, e) => (!newest || e.turn > newest.turn ? e : newest),
    undefined,
  );
}

/** What adding a turn writes: the entry, entries to drop, undo to strip. */
export interface LogChange {
  readonly put: TurnLogEntry;
  /** Turn keys to remove: the oldest, past the limit. */
  readonly drop: readonly string[];
  /** Turn keys whose undo record goes: only the newest keeps one. */
  readonly stripUndo: readonly string[];
}

export function addEntry(log: TurnLog, entry: TurnLogEntry): LogChange {
  const key = String(entry.turn);
  const others = Object.values(log)
    .filter((e) => String(e.turn) !== key)
    .sort((a, b) => a.turn - b.turn);
  const excess = Math.max(0, others.length + 1 - MAX_ENTRIES);
  const dropped = others.slice(0, excess);
  const kept = others.slice(excess);
  return Object.freeze({
    put: entry,
    drop: Object.freeze(dropped.map((e) => String(e.turn))),
    stripUndo: Object.freeze(
      kept.filter((e) => e.undo !== undefined).map((e) => String(e.turn)),
    ),
  });
}
