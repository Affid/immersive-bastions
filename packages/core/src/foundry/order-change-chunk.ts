import { findBastionActor } from "./bastion-actor.ts";
import type { Caller } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import {
  callerAbsent,
  cancelOrder,
  type OrderChangeDeps,
} from "./order-cancel-run.ts";
import { readOrderChange } from "./order-change-read.ts";
import { lockOrders, unlockOrders } from "./order-lock-run.ts";
import { lockMaintainTurn, takeBackTurn } from "./order-maintain-run.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Changing orders (docs/PLAN-PLAY-FIXES.md 6), GM-only work in a chunk of
 * its own that `gm-services` loads on first use: the request is read
 * and its caller checked here.
 */
export async function changeOrder(
  raw: unknown,
  caller: Caller,
  deps: OrderChangeDeps,
): Promise<GmAnswer> {
  const change = readOrderChange(raw);
  if (!change) return refused("malformed");
  // The caller owns the character, or is a GM.
  const owned = deps.kit.ownedBy(change.characterUuid, caller, deps);
  if (!("character" in owned)) return owned;
  if (change.how === "cancel") return cancelOrder(owned, change, caller, deps);
  if (change.how === "back") {
    const absent = callerAbsent(owned, caller, deps);
    if (absent) return refused(absent);
    return { ok: true, value: await takeBackTurn(owned, deps) };
  }
  // Only a GM locks or unlocks; the entry checked only who owns it.
  if (!caller.isGM) return refused("forbidden");
  if (change.how === "unlock") {
    const ids = await unlockOrders(owned.bastion);
    return { ok: true, value: { count: ids.length, maintain: false } };
  }
  const ids = await lockOrders(owned.bastion, deps.port.worldTime());
  const maintain = await lockMaintainTurn(owned, deps);
  return { ok: true, value: { count: ids.length, maintain } };
}

/** Before an advance moves them, the bastion's open orders lock. */
export async function lockBefore(
  character: ActorDocument,
  port: FoundryPort,
): Promise<void> {
  const bastion = findBastionActor(character, port);
  if (bastion) await lockOrders(bastion, port.worldTime());
}

export const orderChangeChunk = Object.freeze({ changeOrder, lockBefore });

export type OrderChangeChunk = typeof orderChangeChunk;
