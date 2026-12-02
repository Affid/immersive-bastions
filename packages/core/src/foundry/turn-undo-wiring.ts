import { forgetAdvance } from "./completions.ts";
import type { GmAction } from "./gm-handlers.ts";
import { ownedBy } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { FoundryPort } from "./port.ts";
import type { UndoHandover } from "./turn-services.ts";
import type { UndoPreview } from "./turn-undo-run.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

/**
 * Undoing the last bastion turn (docs/PLAN-REVERT.md 3.8 to 3.10), in the
 * entry: the GM-only request, and what the Turn Console and the api use.
 * The work is in the turn log's chunk.
 */

export const REVERT_ACTION = "revertTurn";

export interface RevertEnv {
  readonly port: FoundryPort;
  readonly gmState: GmStateStore;
  readonly messages: () => readonly ChatMessageDocument[];
  readonly services: LoadServices;
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly canUserManage: (userId: string, character: ActorDocument) => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
}

function handover(env: RevertEnv, isRunning: () => boolean): UndoHandover {
  return {
    port: env.port,
    gm: env.gmState,
    messages: env.messages,
    isRunning,
    recipients: env.recipients,
    forget: forgetAdvance,
    onError: env.onError,
  };
}

/** The request: only a GM may ask; the chunk works in the character's queue. */
export function revertAction(
  env: RevertEnv,
  isRunning: () => boolean,
): GmAction {
  return (raw, caller) => {
    if (!caller.isGM) return refused("forbidden");
    const uuid = (raw as { characterUuid?: unknown } | null)?.characterUuid;
    const owned = ownedBy(uuid, caller, {
      port: env.port,
      userOwns: env.canUserManage,
    });
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () =>
        (await env.services()).revertTurn(
          owned.character,
          raw,
          handover(env, isRunning),
        ),
    };
  };
}

export interface RevertUi {
  /** Whether any character's last turn has an undo record. */
  available(): Promise<boolean>;
  preview(): Promise<readonly UndoPreview[]>;
  /** Asks the active GM's client; the turn the GM saw, if any. */
  undo(characterUuid: string, turn?: number): Promise<GmAnswer>;
}

export function revertUi(env: RevertEnv, isRunning: () => boolean): RevertUi {
  return {
    available: async () =>
      (await env.services()).undoable(env.port.characters(), env),
    preview: async () =>
      (await env.services()).previewUndo(
        env.port.characters(),
        handover(env, isRunning),
      ),
    undo: (characterUuid, turn) =>
      env.askGm(REVERT_ACTION, {
        characterUuid,
        ...(turn === undefined ? {} : { turn }),
      }),
  };
}

/** The answer in one word, for macros: "reverted", "changed" or why not. */
export function revertResult(answer: GmAnswer): string {
  if (!answer.ok) return answer.code;
  const result = (answer.value as { result?: unknown } | null)?.result;
  return typeof result === "string" ? result : "failed";
}
