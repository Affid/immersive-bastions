import type { GmAction } from "./gm-handlers.ts";
import { ownedBy } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { OrderChangeDeps } from "./order-cancel-run.ts";
import { applyPayment } from "./payments.ts";
import { presenceOf, rollOnce } from "./turn-engine.ts";

/**
 * Changing orders (docs/PLAN-PLAY-FIXES.md 6): the request's name, which
 * the windows send; the GM's chunk checks who asks and does the rest.
 */
export const ORDER_CHANGE_ACTION = "orderChange";

/**
 * What the GM's chunk uses of the entry's rules, handed to it rather
 * than imported (docs/PLAN.md 13, items 115 and 185): its imports of
 * these made the bundler split the entry.
 */
export const orderKit = { applyPayment, ownedBy, presenceOf, rollOnce };

export type OrderKit = typeof orderKit;

export interface OrderChangeEnv extends Omit<
  OrderChangeDeps,
  "kit" | "dropRite"
> {
  readonly services: LoadServices;
}

/** Queued under the character it names, as the other requests are. */
export function orderChangeAction(env: OrderChangeEnv): GmAction {
  return (raw, caller) => ({
    key: String((raw as { characterUuid?: unknown } | null)?.characterUuid),
    run: async () =>
      (await env.services()).changeOrder(raw, caller, {
        ...env,
        kit: orderKit,
      }),
  });
}
