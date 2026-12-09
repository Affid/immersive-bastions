import { MODULE_ID } from "../constants.ts";
import type { PaidFrom } from "../domain/ledger.ts";
import {
  cancelledEntry,
  COPPER_PER_GP,
  creditCopper,
  refundSplit,
} from "../domain/order-cancel.ts";
import { ordersThisTurn } from "../domain/order-lock.ts";
import type { OrderRecord } from "../domain/order-record.ts";
import { entryOf, recordsOf } from "./order-records.ts";
import { deletion } from "./deletion.ts";
import { FLAG, readTurnRecord } from "./flags.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { Owned } from "./gm-owned.ts";
import type { OrderKit } from "./order-change-wiring.ts";
import { peaceCharge } from "./inner-peace-charge.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { isTravel } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A cancel's books, on the active GM's client (docs/PLAN-PLAY-FIXES.md
 * 6): the coins back where they came from and, in one update of the
 * bastion, the ledger entry, the order record, hold and visitor's mark
 * gone, the turn undecided again when this was its only order, and an
 * Empower's Inner Peace charge taken back. The owner's coins go back
 * first and are taken again if the bastion's update fails, as a payment
 * does.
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

/** The coins after the refund, as a payment plan that adds instead. */
function refundPlan(owned: Owned, split: PaidFrom) {
  const credit = (actor: ActorDocument, copper: number) =>
    copper > 0
      ? [
          {
            id: actor.uuid,
            coins: creditCopper(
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

/** Another helm's Travel still recorded, which keeps the turn's mark. */
function otherTravel(owned: Owned, facilityId: string): boolean {
  return Object.entries(recordsOf(owned.bastion)).some(([id, record]) => {
    const room = owned.character.items.get(id);
    return (
      id !== facilityId &&
      isFacility(room) &&
      isTravel(roomKind(room), record.order)
    );
  });
}

/**
 * The turn undecided again when the cancelled order was its only one; a
 * cancelled Travel's mark gone, unless another helm travels
 * (docs/PLAN-KHORVAIRE-ROOMS.md 5).
 */
function turnBack(
  owned: Owned,
  c: Cancelling,
  gm: Pick<GmStateStore, "get">,
): Readonly<Record<string, unknown>> {
  const { bastion } = owned;
  const id = c.facility.id;
  const turn = readTurnRecord(bastion);
  const now = gm.get(bastion.id).turn;
  const undecided =
    turn.mode === "orders" &&
    c.record?.turn === now &&
    !ordersThisTurn(recordsOf(bastion), id, now);
  const calm =
    turn.travel === true &&
    isTravel(roomKind(c.facility), c.order) &&
    !otherTravel(owned, id);
  if (!undecided && !calm) return {};
  return {
    [`${F}.${FLAG.turnRecord}`]: {
      ...turn,
      ...(undecided ? { mode: "undecided" } : {}),
      ...(calm ? { travel: false } : {}),
    },
  };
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
  const plan = refundPlan(owned, split);
  await deps.kit.applyPayment(owned.character, owned.bastion, plan, {
    ...(next ? { [`${F}.${FLAG.ledger}.${next.id}`]: next } : {}),
    [`${F}.${FLAG.orderRecords}.${id}`]: deletion(),
    [`${F}.${FLAG.orderHolds}.${id}`]: deletion(),
    [`${F}.${FLAG.departed}.${id}`]: deletion(),
    ...turnBack(owned, c, deps.gm),
    ...peaceBack(c),
  });
  return (split.character + split.purse) / COPPER_PER_GP;
}
