import type { EventKind } from "./events.ts";
import {
  isRecord,
  readLogEntries,
  readTurnFacts,
  type NoUndo,
  type TurnFacts,
} from "./turn-log-read.ts";

/**
 * The History tab's rows (docs/PLAN-HISTORY.md 3), read from the turn
 * log for one viewer, newest bastion turn first. A held event's name is
 * the GM's alone, as on the cards (8.7); so is whether the newest turn
 * can be undone.
 */

/** An open choice of kind `held`, as the bastion's choices hold it. */
export interface HeldChoice {
  readonly event?: EventKind;
  /** The GM's turn count when it was made. */
  readonly turn: number;
}

/** The newest turn's undo, for the GM: there, or why not. */
export type UndoNote = "can" | NoUndo;

export interface HistoryRow extends Omit<
  TurnFacts,
  "event" | "held" | "noUndo"
> {
  /** The event, when this viewer may see its name. */
  readonly event?: EventKind;
  /** A held event: still waiting for a GM, or answered since. */
  readonly held?: "waits" | "decided";
  readonly undo?: UndoNote;
}

export interface TurnHistory {
  /** Newest first. */
  readonly rows: readonly HistoryRow[];
  /** The oldest turn listed, when turns before it aren't. */
  readonly before?: number;
}

interface Logged extends TurnFacts {
  readonly hasUndo: boolean;
}

function readLogged(key: string, value: unknown): Logged | undefined {
  const facts = readTurnFacts(key, value);
  return facts
    ? { ...facts, hasUndo: isRecord(value) && isRecord(value.undo) }
    : undefined;
}

/** A held event waits while its choice, made during that turn, is open. */
const waits = (e: Logged, open: readonly HeldChoice[]): boolean =>
  open.some((c) => c.event === e.event && c.turn === e.turn - 1);

function undoNote(e: Logged): UndoNote | undefined {
  if (e.hasUndo) return "can";
  return e.noUndo;
}

function rowOf(
  e: Logged,
  open: readonly HeldChoice[],
  isGM: boolean,
  newest: boolean,
): HistoryRow {
  const { event, held } = e;
  const named = event && (!held || isGM) ? event : undefined;
  const note = isGM && newest ? undoNote(e) : undefined;
  return Object.freeze({
    turn: e.turn,
    at: e.at,
    days: e.days,
    mode: e.mode,
    completed: e.completed,
    delivered: e.delivered,
    gold: e.gold,
    ...(named ? { event: named } : {}),
    ...(held && event
      ? { held: waits(e, open) ? ("waits" as const) : ("decided" as const) }
      : {}),
    ...(note ? { undo: note } : {}),
  });
}

/** The log as the viewer sees it, newest turn first. */
export function readHistory(
  raw: unknown,
  open: readonly HeldChoice[],
  viewer: { readonly isGM: boolean },
): TurnHistory {
  const entries = readLogEntries(raw, readLogged);
  const rows = entries
    .map((e, i) => rowOf(e, open, viewer.isGM, i === entries.length - 1))
    .reverse();
  const oldest = entries[0]?.turn;
  return Object.freeze({
    rows: Object.freeze(rows),
    ...(oldest !== undefined && oldest > 1 ? { before: oldest } : {}),
  });
}
