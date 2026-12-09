import type { LedgerEntry } from "../domain/ledger.ts";
import { readLater } from "../domain/order-lock.ts";
import { readOrderRecord, type OrderRecord } from "../domain/order-record.ts";
import { flag, FLAG, readLedger } from "./flags.ts";
import { openOrderEntries } from "./room-store.ts";
import type { ActorDocument, FlagDocument } from "./types.ts";

/**
 * A bastion's order records with their lock, card and turn
 * (docs/PLAN-PLAY-FIXES.md 6), for the chunks that change and show
 * orders; the entry's reader leaves those out to stay small.
 */
type Records = Readonly<Record<string, OrderRecord>>;

const ID = /^[A-Za-z0-9]{1,64}$/;
const MAX_RECORDS = 64;

export function recordsOf(bastion: FlagDocument): Records {
  const raw = flag(bastion, FLAG.orderRecords);
  if (typeof raw !== "object" || raw === null) return {};
  const entries = Object.entries(raw as Readonly<Record<string, unknown>>)
    .filter(([id]) => ID.test(id))
    .slice(0, MAX_RECORDS)
    .flatMap(([id, stored]) => {
      const record = readOrderRecord(stored);
      return record ? [[id, { ...record, ...readLater(stored) }] as const] : [];
    });
  return Object.fromEntries(entries);
}

export function recordOf(
  bastion: FlagDocument,
  facilityId: string,
): OrderRecord | undefined {
  return recordsOf(bastion)[facilityId];
}

/** The order's ledger entry: the record's, else an open one for the room. */
export function entryOf(
  bastion: ActorDocument,
  facilityId: string,
  record: OrderRecord | undefined,
): LedgerEntry | undefined {
  if (record?.entryId) return readLedger(bastion)[record.entryId];
  return openOrderEntries(bastion, facilityId)[0];
}
