import { outcomeOf } from "../domain/outcomes.ts";
import type { CompletionDeps } from "./completions.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { SettingsStore } from "./settings.ts";
import type { ActorDocument } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * Orders with an outcome of their own (docs/PLAN.md 8.6) run from the
 * GM's chunk: the entry only hands them what they need.
 */
export interface OutcomeEnv {
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly gmState: GmStateStore;
  readonly recipients: (character: ActorDocument) => readonly string[];
  /** The GM's charm items, for the Manifest Zone's charm. */
  readonly settings: SettingsStore;
}

export function outcomeHooks(
  env: OutcomeEnv,
): Pick<CompletionDeps, "onOutcome" | "readyForOutcome"> {
  return {
    readyForOutcome: async () => {
      await env.services();
    },
    onOutcome: async (facility, order) => {
      const kind = outcomeOf(roomKind(facility), order);
      if (!kind) return;
      await (
        await env.services()
      ).outcomeDone(facility, kind, {
        port: env.port,
        recipients: env.recipients,
        turnOf: (bastion) => env.gmState.get(bastion.id).turn,
        gm: env.gmState,
        settings: env.settings,
      });
    },
  };
}
