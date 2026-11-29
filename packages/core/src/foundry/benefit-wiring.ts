import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { FoundryPort } from "./port.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import { trainingCardButtons } from "./train-choose.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

/** A training card's "Who trained?" button. */
export function trainingCard(env: {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly isOwner: (actor: ActorDocument) => boolean;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
}): (
  container: Element | null,
  message: ChatMessageDocument,
  character: ActorDocument | undefined,
) => void {
  const deps = {
    port: env.port,
    askGm: env.askGm,
    onError: env.onError,
    isGM: env.isGM,
    canManage: (actor: ActorDocument) => env.isGM() || env.isOwner(actor),
  };
  return (container, message, character) => {
    trainingCardButtons(container, message, character, {
      ...deps,
      ...(env.outcomeAsk ? { outcomeAsk: env.outcomeAsk } : {}),
    });
  };
}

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
          userOwns: env.userOwns,
        }),
    };
  };
}
