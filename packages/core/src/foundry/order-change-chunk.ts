import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { cancelOrder, type OrderChangeDeps } from "./order-cancel-run.ts";
import { readOrderChange } from "./order-change-read.ts";

/**
 * Changing orders (docs/PLAN-PLAY-FIXES.md 6), GM-only work in a chunk of
 * its own that `gm-services` loads on first use: the request is read
 * here, for the character the entry checked the caller may act for.
 */
export async function changeOrder(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: OrderChangeDeps,
): Promise<GmAnswer> {
  const change = readOrderChange(raw);
  if (change?.characterUuid !== owned.character.uuid)
    return refused("malformed");
  if (change.how === "cancel") return cancelOrder(owned, change, caller, deps);
  return refused("malformed");
}

export const orderChangeChunk = Object.freeze({ changeOrder });

export type OrderChangeChunk = typeof orderChangeChunk;
