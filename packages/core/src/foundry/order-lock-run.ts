import { MODULE_ID } from "../constants.ts";
import { lockedIds, openIds } from "../domain/order-lock.ts";
import { readOrderRecords } from "../domain/order-record.ts";
import { flag, FLAG } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Locking and unlocking a bastion's orders (docs/PLAN-PLAY-FIXES.md 6),
 * on a GM's client, in one update of the bastion: a lock keeps the world
 * time on each open record; an unlock clears it on each locked one.
 */
const RECORDS = `flags.${MODULE_ID}.${FLAG.orderRecords}`;

async function setLock(
  bastion: ActorDocument,
  ids: readonly string[],
  value: number | null,
): Promise<readonly string[]> {
  if (ids.length > 0)
    await bastion.update(
      Object.fromEntries(ids.map((id) => [`${RECORDS}.${id}.lockedAt`, value])),
    );
  return ids;
}

const recordsOf = (bastion: ActorDocument) =>
  readOrderRecords(flag(bastion, FLAG.orderRecords));

/** Locks the open orders at `now`; the facility ids it locked. */
export function lockOrders(
  bastion: ActorDocument,
  now: number,
): Promise<readonly string[]> {
  return setLock(bastion, openIds(recordsOf(bastion)), now);
}

/** Opens the locked orders again until the next lock. */
export function unlockOrders(
  bastion: ActorDocument,
): Promise<readonly string[]> {
  return setLock(bastion, lockedIds(recordsOf(bastion)), null);
}
