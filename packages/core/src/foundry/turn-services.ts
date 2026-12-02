import { liveLoreJournals } from "./live-journal.ts";
import type { TurnLogChunk } from "./turn-log-chunk.ts";
import type { TurnLogEnv } from "./turn-log-write.ts";
import type { JournalDoc } from "./turn-snapshot.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The turn log and its undo (docs/PLAN-REVERT.md), GM-only work: the
 * entry hands over what it has, `gm-services` adds the live journals and
 * a timer, and the work loads from a chunk of its own on first use.
 */

/** What the entry hands over; the chunk adds the rest. */
export type TurnLogHandover = Omit<TurnLogEnv, "journals" | "wait">;

const liveJournals = {
  get: (id: string): JournalDoc | undefined =>
    liveLoreJournals.get(id) as unknown as JournalDoc | undefined,
};

const timer = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function logEnv(env: TurnLogHandover): TurnLogEnv {
  return { ...env, journals: liveJournals, wait: timer };
}

let loaded: TurnLogChunk | undefined;
let loading: Promise<TurnLogChunk> | undefined;

/** The chunk, loaded once; a failed load is tried again next time. */
function chunk(): Promise<TurnLogChunk> {
  loading ??= import("./turn-log-chunk.ts").then(
    (m) => {
      loaded = m.turnLogChunk;
      return loaded;
    },
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

export const turnServices = Object.freeze({
  /** Before a bastion turn's work: the snapshot to compare with. */
  startTurnLog: async (
    character: ActorDocument,
    days: number,
    env: TurnLogHandover,
  ): Promise<void> => {
    (await chunk()).startTurnLog(character, days, logEnv(env));
  },
  /** Once the turn has settled: its entry in the turn log. */
  endTurnLog: async (
    character: ActorDocument,
    env: TurnLogHandover,
  ): Promise<void> => {
    await (await chunk()).endTurnLog(character, logEnv(env));
  },
  /** Whether a character's turn is still being recorded. */
  recording: (characterUuid: string): boolean =>
    loaded?.recording(characterUuid) ?? false,
});
