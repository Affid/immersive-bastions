import { endTurnLog, recording, startTurnLog } from "./turn-log-write.ts";

/**
 * The turn log and its undo (docs/PLAN-REVERT.md): a chunk of its own,
 * loaded by `gm-services` on a GM's client when a turn first ends, so the
 * GM chunk keeps its room. Players never fetch it.
 */
export const turnLogChunk = Object.freeze({
  startTurnLog,
  endTurnLog,
  recording,
});

export type TurnLogChunk = typeof turnLogChunk;
