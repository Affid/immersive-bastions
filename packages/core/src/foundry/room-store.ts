import { MODULE_ID } from "../constants.ts";
import type { LockedBatch } from "../domain/completion.ts";
import { openEntriesFor, type LedgerEntry } from "../domain/ledger.ts";
import { readHold, type OrderHold } from "../domain/order-hold.ts";
import { readOrderRecord, type OrderRecord } from "../domain/order-record.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { findBastionActor } from "./bastion-actor.ts";
import {
  flag,
  FLAG,
  readLedger,
  readLockedValue,
  readPendingValues,
  type PendingDelivery,
} from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem, FlagDocument } from "./types.ts";
import { deletion } from "./deletion.ts";

/**
 * What the module keeps per room: locked results, deliveries in progress
 * and the GM's record of the room's order. They live on the bastion
 * actor, which only the GM's client writes (players are Observers), not
 * on the facility, which the player owns. A room waits for payment while
 * its order's ledger entry is awaiting: no flag to remove.
 */

/** The bastion actor that keeps a facility's records. */
export function bastionOfRoom(
  facility: FacilityItem,
  port: FoundryPort,
): ActorDocument | undefined {
  const character = facility.parent;
  return character ? findBastionActor(character, port) : undefined;
}

/** Whether the room's order waits for payment, by the ledger. */
export function awaitsPayment(
  bastion: FlagDocument | undefined,
  facilityId: string,
): boolean {
  if (!bastion) return false;
  return Object.values(readLedger(bastion)).some(
    (e) =>
      e.facilityId === facilityId &&
      e.source === "order" &&
      e.status === "awaiting",
  );
}

/** The room's order entries still awaiting or locked, oldest first. */
export function openOrderEntries(
  bastion: FlagDocument,
  facilityId: string,
): readonly LedgerEntry[] {
  return openEntriesFor(readLedger(bastion), facilityId).filter(
    (e) => e.source === "order",
  );
}

function roomValue(
  bastion: FlagDocument | undefined,
  key: string,
  facilityId: string,
): unknown {
  const stored = bastion ? flag(bastion, key) : undefined;
  return typeof stored === "object" && stored !== null
    ? (stored as Readonly<Record<string, unknown>>)[facilityId]
    : undefined;
}

export function lockedOf(
  bastion: FlagDocument | undefined,
  facilityId: string,
): LockedBatch | undefined {
  return readLockedValue(roomValue(bastion, FLAG.lockedResults, facilityId));
}

export function pendingOf(
  bastion: FlagDocument | undefined,
  facilityId: string,
): readonly PendingDelivery[] {
  return readPendingValues(roomValue(bastion, FLAG.deliveries, facilityId));
}

export function orderRecordOf(
  bastion: FlagDocument | undefined,
  facilityId: string,
): OrderRecord | undefined {
  return readOrderRecord(roomValue(bastion, FLAG.orderRecords, facilityId));
}

export function holdOf(
  bastion: FlagDocument | undefined,
  facilityId: string,
): OrderHold | undefined {
  return readHold(roomValue(bastion, FLAG.orderHolds, facilityId));
}

/**
 * What the room's recruit order brings in, as the GM's client recorded it
 * when the order was issued; the facility's own flag isn't trusted.
 */
export function recruitOf(
  facility: FacilityItem,
  port: FoundryPort,
): RecruitChoice | undefined {
  const record = orderRecordOf(bastionOfRoom(facility, port), facility.id);
  return record?.order === "recruit"
    ? (record.recruit ?? undefined)
    : undefined;
}

/** What holds a room, read once. */
export interface RoomHold {
  readonly awaitingPayment: boolean;
  /** Held by the check before each advance, until a GM decides. */
  readonly held: boolean;
  readonly locked: LockedBatch | undefined;
  readonly pending: readonly PendingDelivery[];
}

export function roomHold(facility: FacilityItem, port: FoundryPort): RoomHold {
  const bastion = bastionOfRoom(facility, port);
  return {
    awaitingPayment: awaitsPayment(bastion, facility.id),
    held: holdOf(bastion, facility.id) !== undefined,
    locked: lockedOf(bastion, facility.id),
    pending: pendingOf(bastion, facility.id),
  };
}

const path = (...parts: string[]): string => parts.join(".");

export function setLocked(
  bastion: FlagDocument,
  facilityId: string,
  batch: LockedBatch,
): Promise<unknown> {
  return bastion.setFlag(
    MODULE_ID,
    path(FLAG.lockedResults, facilityId),
    batch,
  );
}

export function clearLocked(
  bastion: FlagDocument,
  facilityId: string,
): Promise<unknown> {
  return bastion.unsetFlag(MODULE_ID, path(FLAG.lockedResults, facilityId));
}

export function setPending(
  bastion: FlagDocument,
  facilityId: string,
  pending: PendingDelivery,
): Promise<unknown> {
  const { key, ...record } = pending;
  return bastion.setFlag(
    MODULE_ID,
    path(FLAG.deliveries, facilityId, key),
    record,
  );
}

export function setPendingField(
  bastion: FlagDocument,
  facilityId: string,
  key: string,
  field: "delivered" | "confirmed",
  value: number | boolean,
): Promise<unknown> {
  return bastion.setFlag(
    MODULE_ID,
    path(FLAG.deliveries, facilityId, key, field),
    value,
  );
}

export function clearPending(
  bastion: FlagDocument,
  facilityId: string,
  key: string,
): Promise<unknown> {
  return bastion.unsetFlag(MODULE_ID, path(FLAG.deliveries, facilityId, key));
}

export function setOrderRecord(
  bastion: FlagDocument,
  facilityId: string,
  record: OrderRecord,
): Promise<unknown> {
  return bastion.setFlag(
    MODULE_ID,
    path(FLAG.orderRecords, facilityId),
    record,
  );
}

export function setHold(
  bastion: FlagDocument,
  facilityId: string,
  hold: OrderHold,
): Promise<unknown> {
  return bastion.setFlag(MODULE_ID, path(FLAG.orderHolds, facilityId), hold);
}

export function clearHold(
  bastion: FlagDocument,
  facilityId: string,
): Promise<unknown> {
  return bastion.unsetFlag(MODULE_ID, path(FLAG.orderHolds, facilityId));
}

export function clearOrderRecord(
  bastion: FlagDocument,
  facilityId: string,
): Promise<unknown> {
  return bastion.unsetFlag(MODULE_ID, path(FLAG.orderRecords, facilityId));
}

/** A removed room's records go, in one update; a Museum's study ends. */
export function forgetRoomRecords(
  bastion: FlagDocument,
  facilityId: string,
): Promise<unknown> {
  const gone = (key: string): string =>
    `flags.${MODULE_ID}.${key}.${facilityId}`;
  const study = flag(bastion, FLAG.study) as
    { facilityId?: unknown } | undefined;
  return bastion.update({
    ...(study?.facilityId === facilityId
      ? { [`flags.${MODULE_ID}.${FLAG.study}`]: deletion() }
      : {}),
    [gone(FLAG.lockedResults)]: deletion(),
    [gone(FLAG.deliveries)]: deletion(),
    [gone(FLAG.orderRecords)]: deletion(),
    [gone(FLAG.orderHolds)]: deletion(),
    [gone(FLAG.visits)]: deletion(),
    [gone(FLAG.departed)]: deletion(),
    [gone(FLAG.undeadReturns)]: deletion(),
  });
}
