import { liveLoreJournals } from "./live-journal.ts";
import { orderChangeServices } from "./order-change-services.ts";
import type { DayCall } from "./completions.ts";
import type { TurnLogChunk } from "./turn-log-chunk.ts";
import type { TurnLogEnv } from "./turn-log-write.ts";
import type { JournalDoc } from "./turn-snapshot.ts";
import type { UndoEnv, UndoPreview } from "./turn-undo-run.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The turn log and its undo (docs/PLAN-REVERT.md), GM-only work: the
 * entry hands over what it has, `gm-services` adds the live journals and
 * a timer, and the work loads from a chunk of its own on first use.
 */

/** What the entry hands over; the chunk adds the rest. */
export type TurnLogHandover = Omit<TurnLogEnv, "journals" | "wait">;

/** What the entry hands over for the undo. */
export type UndoHandover = Omit<UndoEnv, "journals">;

const liveJournals = {
  get: (id: string): JournalDoc | undefined =>
    liveLoreJournals.get(id) as unknown as JournalDoc | undefined,
};

const timer = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function logEnv(env: TurnLogHandover): TurnLogEnv {
  return { ...env, journals: liveJournals, wait: timer };
}

function undoEnv(env: UndoHandover): UndoEnv {
  return { ...env, journals: liveJournals };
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
  /** Before a bastion turn's work, or a day's: the snapshot to compare with. */
  startTurnLog: async (
    character: ActorDocument,
    days: number,
    env: TurnLogHandover,
    day?: DayCall,
  ): Promise<void> => {
    // Orders lock before they move (PLAN-PLAY-FIXES.md 6), and before
    // the snapshot, so an undo keeps them locked; in the character's
    // queue, so a cancel already asked for finishes first.
    await env
      .serial(character.uuid, () =>
        orderChangeServices.lockBefore(character, env.port),
      )
      .catch(env.onError);
    await (await chunk()).startTurnLog(character, days, logEnv(env), day);
  },
  /** Once the turn (or day) has settled: its entry (or the days' record). */
  endTurnLog: async (
    character: ActorDocument,
    env: TurnLogHandover,
    day?: boolean,
  ): Promise<void> => {
    await (await chunk()).endTurnLog(character, logEnv(env), day);
  },

  /** Whether a character's turn is still being recorded. */
  recording: (characterUuid: string): boolean =>
    loaded?.recording(characterUuid) ?? false,
  /** Whether any character's last turn has an undo record. */
  undoable: async (
    characters: readonly ActorDocument[],
    env: Pick<UndoHandover, "port">,
  ): Promise<boolean> => (await chunk()).undoable(characters, env),
  /** The Turn Console's preview of undoing each last turn. */
  previewUndo: async (
    characters: readonly ActorDocument[],
    env: UndoHandover,
  ): Promise<readonly UndoPreview[]> =>
    (await chunk()).previewUndo(characters, undoEnv(env)),
  /** The undo request's work, on the active GM's client. */
  revertTurn: async (
    character: ActorDocument,
    raw: unknown,
    env: UndoHandover,
  ): Promise<GmAnswer> =>
    (await chunk()).revertTurn(character, raw, undoEnv(env)),
});
