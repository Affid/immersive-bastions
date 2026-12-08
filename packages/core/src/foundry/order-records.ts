import { readLater } from "../domain/order-lock.ts";
import { readOrderRecord, type OrderRecord } from "../domain/order-record.ts";
import { flag, FLAG } from "./flags.ts";
import type { FlagDocument } from "./types.ts";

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
