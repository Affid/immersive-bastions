import { MODULE_ID } from "../constants.ts";
import type { LedgerEntry, PaidFrom } from "../domain/ledger.ts";
import {
  cancelledEntry,
  COPPER_PER_GP,
  refundSplit,
} from "../domain/order-cancel.ts";
import { ordersThisTurn } from "../domain/order-lock.ts";
import { readOrderRecords, type OrderRecord } from "../domain/order-record.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG, readLedger, readTurnRecord } from "./flags.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { Owned } from "./gm-owned.ts";
import type { OrderKit } from "./order-kit.ts";
import { peaceCharge } from "./inner-peace-charge.ts";
import { openOrderEntries } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * A cancel's books, on the active GM's client (docs/PLAN-PLAY-FIXES.md
 * 6): the coins back where they came from and, in one update of the
 * bastion, the ledger entry, the order record and hold gone, the turn
 * undecided again when this was its only order, and an Empower's Inner
 * Peace charge taken back. The owner's coins go back first and are taken
 * again if the bastion's update fails, as a payment does.
 */
export interface Cancelling {
  readonly facility: FacilityItem;
  readonly order: string;
  readonly record: OrderRecord | undefined;
  readonly refund: boolean;
}

const F = `flags.${MODULE_ID}`;
const NONE: PaidFrom = { character: 0, purse: 0 };
const NO_COINS = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };

/** The order's ledger entry: the record's, else an open one for the room. */
export function entryOf(
  bastion: ActorDocument,
  facilityId: string,
  record: OrderRecord | undefined,
): LedgerEntry | undefined {
  if (record?.entryId) return readLedger(bastion)[record.entryId];
  return openOrderEntries(bastion, facilityId)[0];
}

/** The coins after the refund, as a payment plan that adds instead. */
function refundPlan(owned: Owned, split: PaidFrom, kit: OrderKit) {
  const credit = (actor: ActorDocument, copper: number) =>
    copper > 0
      ? [
          {
            id: actor.uuid,
            coins: kit.creditCopper(
              { ...NO_COINS, ...actor.system.currency },
              copper,
            ),
            paidCopper: 0,
          },
        ]
      : [];
  return [
    ...credit(owned.character, split.character),
    ...credit(owned.bastion, split.purse),
  ];
}

/** The turn undecided again when the cancelled order was its only one. */
function turnBack(
  bastion: ActorDocument,
  facilityId: string,
  record: OrderRecord | undefined,
  gm: Pick<GmStateStore, "get">,
): Readonly<Record<string, unknown>> {
  const turn = readTurnRecord(bastion);
  const now = gm.get(bastion.id).turn;
  if (turn.mode !== "orders" || record?.turn !== now) return {};
  const records = readOrderRecords(flag(bastion, FLAG.orderRecords));
  if (ordersThisTurn(records, facilityId, now)) return {};
  return { [`${F}.${FLAG.turnRecord}`]: { ...turn, mode: "undecided" } };
}

/** An Empower's Inner Peace charge, taken back with its order. */
function peaceBack(c: Cancelling): Readonly<Record<string, unknown>> {
  return Object.keys(peaceCharge(c.facility, c.order)).length > 0
    ? { [`${F}.${FLAG.innerPeace}`]: deletion() }
    : {};
}

/** Writes the books; the gold refunded, in gp. */
export async function cancelBooks(
  owned: Owned,
  c: Cancelling,
  deps: {
    readonly now: number;
    readonly gm: Pick<GmStateStore, "get">;
    readonly kit: OrderKit;
  },
): Promise<number> {
  const id = c.facility.id;
  const entry = entryOf(owned.bastion, id, c.record);
  const next = entry ? cancelledEntry(entry, c.refund, deps.now) : undefined;
  const split =
    entry && next?.status === "refunded" ? refundSplit(entry) : NONE;
  const plan = refundPlan(owned, split, deps.kit);
  await deps.kit.applyPayment(owned.character, owned.bastion, plan, {
    ...(next ? { [`${F}.${FLAG.ledger}.${next.id}`]: next } : {}),
    [`${F}.${FLAG.orderRecords}.${id}`]: deletion(),
    [`${F}.${FLAG.orderHolds}.${id}`]: deletion(),
    ...turnBack(owned.bastion, id, c.record, deps.gm),
    ...peaceBack(c),
  });
  return (split.character + split.purse) / COPPER_PER_GP;
}
