import type { CompletionDeps, DayCall, HookBus } from "./completions.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { TurnLogHandover } from "./turn-services.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

/**
 * The turn log's two calls in the advance wrapper (docs/PLAN-REVERT.md
 * 3.2), in the entry; the work is in the GM's chunk.
 */
export interface TurnLogWiringEnv {
  readonly port: FoundryPort;
  readonly gmState: GmStateStore;
  readonly messages: () => readonly ChatMessageDocument[];
  readonly hooks: HookBus;
  readonly onError: (error: unknown) => void;
  readonly services: LoadServices;
}

export function turnLogHooks(
  env: TurnLogWiringEnv,
  serial: Serializer,
): NonNullable<CompletionDeps["turnLog"]> {
  const handover: TurnLogHandover = {
    port: env.port,
    gm: env.gmState,
    messages: env.messages,
    hooks: env.hooks,
    serial,
    onError: env.onError,
  };
  return {
    start: async (actor: ActorDocument, days: number, day?: DayCall) => {
      await (await env.services()).startTurnLog(actor, days, handover, day);
    },
    end: async (actor: ActorDocument, day?: boolean) => {
      await (await env.services()).endTurnLog(actor, handover, day);
    },
  };
}
