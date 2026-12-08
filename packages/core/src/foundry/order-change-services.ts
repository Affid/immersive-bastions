import type { Caller } from "./gm-handlers.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { OrderChangeDeps } from "./order-cancel-run.ts";
import type { OrderChangeChunk } from "./order-change-chunk.ts";
import type { FoundryPort } from "./port.ts";
import { dropRite } from "./rite-grant.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Cancelling and locking orders (docs/PLAN-PLAY-FIXES.md 6), GM-only
 * work that loads from a chunk of its own on first use.
 */
let loading: Promise<OrderChangeChunk> | undefined;

/** The chunk, loaded once; a failed load is tried again next time. */
function chunk(): Promise<OrderChangeChunk> {
  loading ??= import("./order-change-chunk.ts").then(
    (m) => m.orderChangeChunk,
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

export const orderChangeServices = Object.freeze({
  /** Before an advance moves them: the bastion's open orders lock. */
  lockBefore: async (
    character: ActorDocument,
    port: FoundryPort,
  ): Promise<void> => (await chunk()).lockBefore(character, port),
  /** An owner's or a GM's cancel, lock or unlock (a request). */
  changeOrder: async (
    raw: unknown,
    caller: Caller,
    deps: Omit<OrderChangeDeps, "dropRite">,
  ): Promise<GmAnswer> =>
    (await chunk()).changeOrder(raw, caller, { ...deps, dropRite }),
});
