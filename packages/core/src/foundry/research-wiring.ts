import type { ChatMessageDocument } from "./types.ts";
import type { GmAction } from "./gm-handlers.ts";
import type { ResearchButtonDeps } from "./research-buttons.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import { refused } from "./gm-request.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { ActorDocument } from "./types.ts";

/** The GM's request that answers, drops or picks waiting research. */
export const RESEARCH_ACTION = "researchAction";

/**
 * The GM's research buttons are GM-only code in the GM's chunk: the
 * entry asks it to draw a card's buttons and to wire a window's.
 */
export interface ResearchGmEnv extends ResearchButtonDeps {
  readonly services: LoadServices;
}

/** Wires the GM's research buttons under `root`, from the GM's chunk. */
export function gmResearchWire(env: ResearchGmEnv): (root: ParentNode) => void {
  return (root) => {
    if (!env.isGM()) return;
    env
      .services()
      .then((gm) => {
        gm.wireResearchButtons(root, env);
      })
      .catch(env.onError);
  };
}

/** A research card's buttons for a GM, from the GM's chunk. */
export function gmResearchCard(
  env: ResearchGmEnv,
): (
  container: Element | null,
  message: ChatMessageDocument,
  character: ActorDocument | undefined,
) => void {
  return (container, message, character) => {
    if (!container || !character || !env.isGM()) return;
    env
      .services()
      .then((gm) => {
        gm.researchCardButtons(container, message, character, env);
      })
      .catch(env.onError);
  };
}

export interface ResearchEnv extends OwnedDeps {
  readonly services: LoadServices;
  readonly recipients: (character: ActorDocument) => readonly string[];
}

/**
 * A GM's answer to waiting research (docs/PLAN.md 8.6), on the active
 * GM's client: only GMs may ask; the GM's chunk does the rest in the
 * character's queue.
 */
export function researchAction(env: ResearchEnv): GmAction {
  return (raw, caller) => {
    if (!caller.isGM) return refused("forbidden");
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      env,
    );
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () =>
        (await env.services()).answerResearch(owned, raw, caller, {
          port: env.port,
          recipients: env.recipients,
        }),
    };
  };
}
