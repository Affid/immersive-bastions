import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { OrderChangeDeps } from "./order-cancel-run.ts";
import { orderKit } from "./order-kit.ts";

/**
 * A request to change orders, on the active GM's client: the entry checks
 * the caller may act for the character; the GM's chunk does the rest in
 * its queue.
 */
export interface OrderChangeEnv
  extends OwnedDeps, Omit<OrderChangeDeps, "kit" | "dropRite"> {
  readonly services: LoadServices;
}

export function orderChangeAction(env: OrderChangeEnv): GmAction {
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
        (await env.services()).changeOrder(owned, raw, caller, {
          ...env,
          kit: orderKit,
        }),
    };
  };
}
