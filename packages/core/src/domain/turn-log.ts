import {
  isRecord,
  MAX_ENTRIES,
  readLogEntries,
  readTurnFacts,
  type TurnFacts,
} from "./turn-log-read.ts";
import { readUndo, type UndoRecord } from "./turn-undo.ts";

export {
  MAX_ENTRIES,
  MAX_LINES,
  type CompletedLine,
  type DeliveredLine,
  type NoUndo,
  type TurnLogMode,
} from "./turn-log-read.ts";

/**
 * The turn log on the bastion actor (docs/PLAN.md 7.1): one entry
 * per bastion turn, keyed by the GM's turn count after it, with the undo
 * record on the newest entry only. Only the active GM's client writes
 * it; it is read with limits. The History tab reads it without the undo
 * record (`turn-log-read.ts`).
 */

export interface TurnLogEntry extends TurnFacts {
  readonly undo?: UndoRecord;
}

/** Keyed by turn, as stored in the bastion actor's flags. */
export type TurnLog = Readonly<Record<string, TurnLogEntry>>;

function readEntry(key: string, v: unknown): TurnLogEntry | undefined {
  const facts = readTurnFacts(key, v);
  if (!facts) return undefined;
  const undo = isRecord(v) ? readUndo(v.undo) : undefined;
  return undo ? Object.freeze({ ...facts, undo }) : facts;
}

/** The log in a flag's value: the newest entries, malformed ones left out. */
export function readTurnLog(raw: unknown): TurnLog {
  return Object.freeze(
    Object.fromEntries(
      readLogEntries(raw, readEntry).map((e) => [String(e.turn), e]),
    ),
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
