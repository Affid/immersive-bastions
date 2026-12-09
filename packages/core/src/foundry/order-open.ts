import { MODULE_ID } from "../constants.ts";
import type { LedgerEntry } from "../domain/ledger.ts";
import { entryOf, recordsOf } from "./order-records.ts";
import type { FoundryPort } from "./port.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * Running orders as the Bastion window and the Turn Console show them
 * (docs/PLAN-PLAY-FIXES.md 6): open from the record until it locks, and
 * who may cancel or change each. The GM's client checks again.
 */
export interface OrderLine {
  readonly facilityId: string;
  readonly room: string;
  readonly order: string;
  /** The craft's item by name; empty without one. */
  readonly item: string;
  readonly done: number;
  readonly max: number;
  /** Recorded and not locked yet. */
  readonly open: boolean;
  /** The order's ledger entry, for the money a cancel gives back. */
  readonly entry?: LedgerEntry;
}

export interface OrderViewer {
  readonly isGM: boolean;
  readonly canManage: boolean;
  /** The setting: owners may change orders until a GM locks them. */
  readonly changeOrders: boolean;
}

type NamePort = Pick<FoundryPort, "fromUuidSync" | "localize">;

function itemName(uuid: string | null | undefined, port: NamePort): string {
  if (!uuid) return "";
  const found = port.fromUuidSync(uuid) as { name?: unknown } | undefined;
  return typeof found?.name === "string"
    ? found.name
    : port.localize(`${MODULE_ID}.console.unknownItem`);
}

export function orderLines(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  port: NamePort,
): readonly OrderLine[] {
  const records = bastion ? recordsOf(bastion) : {};
  const facilities = character.items.filter(isFacility) as FacilityItem[];
  return facilities.flatMap((facility) => {
    const { progress, craft } = facility.system;
    const max = progress.max ?? 0;
    if (progress.order === "" || max <= 0) return [];
    const record = records[facility.id];
    const entry = bastion ? entryOf(bastion, facility.id, record) : undefined;
    const line: OrderLine = {
      facilityId: facility.id,
      room: facility.name,
      order: progress.order,
      item: itemName(craft.item, port),
      done: progress.value,
      max,
      open: record !== undefined && record.lockedAt === undefined,
      ...(entry ? { entry } : {}),
    };
    return [line];
  });
}

/** A GM cancels any order; the owner an open one, while the setting allows. */
export const mayCancel = (line: OrderLine, who: OrderViewer): boolean =>
  who.isGM || (who.changeOrders && who.canManage && line.open);

/** Change is a cancel, then a new order: only while the order is open. */
export const mayChange = (line: OrderLine, who: OrderViewer): boolean =>
  line.open && mayCancel(line, who);
