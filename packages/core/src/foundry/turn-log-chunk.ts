import type { DayCall } from "./completions.ts";
import type { ActorDocument } from "./types.ts";
import { endDay, startDay } from "./turn-days-write.ts";
import {
  endTurnLog,
  recording,
  startTurnLog,
  type TurnLogEnv,
} from "./turn-log-write.ts";
import { previewUndo, revertTurn, undoable } from "./turn-undo-run.ts";

/**
 * The turn log and its undo (docs/PLAN-REVERT.md): a chunk of its own,
 * loaded by `gm-services` on a GM's client when a turn first ends, so the
 * GM chunk keeps its room. Players never fetch it. A day's advance in
 * calendar mode is captured here too (docs/PLAN.md 13).
 */
export const turnLogChunk = Object.freeze({
  startTurnLog: (
    character: ActorDocument,
    days: number,
    env: TurnLogEnv,
    day?: DayCall,
  ): Promise<void> =>
    day
      ? startDay(character, day.deferred, env)
      : startTurnLog(character, days, env),
  /** `day`: closes the day its start opened, never a turn's end. */
  endTurnLog: (
    character: ActorDocument,
    env: TurnLogEnv,
    day?: boolean,
  ): Promise<void> =>
    day ? endDay(character, env) : endTurnLog(character, env),
  recording,
  previewUndo,
  undoable,
  revertTurn,
});

export type TurnLogChunk = typeof turnLogChunk;
