import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { ActorDocument } from "./types.ts";

/** The request for a benefit: pour, meditate, stop, train (M6 part 2). */
export const BENEFIT_ACTION = "benefitAction";

export interface BenefitEnv extends OwnedDeps {
  readonly services: LoadServices;
  readonly recipients: (character: ActorDocument) => readonly string[];
  readonly gmState: GmStateStore;
}

/**
 * A benefit asked for by an owner of the room's character or a GM
 * (docs/PLAN.md 8.6), on the active GM's client: who asks is checked
 * here; the GM's chunk does the rest in the character's queue.
 */
export function benefitAction(env: BenefitEnv): GmAction {
  return (raw, caller) => {
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      env,
    );
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () =>
        (await env.services()).answerBenefit(owned, raw, caller, {
          port: env.port,
          recipients: env.recipients,
          gm: env.gmState,
        }),
    };
  };
}
