import { MODULE_ID } from "../constants.ts";
import {
  paidAmount,
  runningCard,
  type OrderChoice,
  type OrderCard,
} from "../domain/adoption.ts";
import { createEntry, transition, type LedgerEntry } from "../domain/ledger.ts";
import type { OrderHold } from "../domain/order-hold.ts";
import { recordFor } from "../domain/order-record.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import { orderCardsOf } from "./adoption-cards.ts";
import type { AdoptCtx } from "./adoption-apply.ts";
import { deletion } from "./deletion.ts";
import { FLAG } from "./flags.ts";
import type { Held } from "./order-audit.ts";
import { holdOf, orderRecordOf } from "./room-store.ts";
import { isFacility, type FacilityItem } from "./types.ts";

/**
 * A held room's running order, as the GM decided in the adoption wizard
 * (docs/PLAN.md 8.10): Paid already, Owner pays (Accept), Free, or Reset.
 * dnd5e's card for the order is linked to its entry, so its own Pay
 * buttons give way to the module's.
 */

const flags = `flags.${MODULE_ID}`;

/** The entry Paid already or Free writes; none when it costs nothing. */
function settledEntry(
  facility: FacilityItem,
  room: RoomOrder,
  amountGp: number,
  paid: boolean,
  ctx: AdoptCtx,
): LedgerEntry | undefined {
  if (amountGp <= 0) return undefined;
  const now = ctx.deps.port.worldTime();
  const entry = createEntry({
    id: ctx.deps.port.randomId(),
    facilityId: facility.id,
    source: "order",
    order: room.order,
    amountGp,
    status: "awaiting",
    createdAt: now,
  });
  return transition(entry, paid ? "paid" : "waived", now);
}

/** Paid already or Free: recorded as it runs, settled in the books. */
async function settle(
  held: Held,
  hold: OrderHold,
  paid: boolean,
  card: OrderCard | undefined,
  ctx: AdoptCtx,
): Promise<boolean> {
  const { facility, bastion } = held;
  const room = ctx.deps.kit.roomOrderOf(facility);
  await ctx.deps.kit.loadCraftItem(room, ctx.deps.port);
  if (
    hold.reason === "unlisted" &&
    ctx.deps.kit.unlistedChange(facility, room, hold, ctx.deps)
  )
    return false;
  const price = await ctx.deps.kit.priceRoom(facility, room, ctx.deps);
  const rulesGp = price.costGp ?? hold.costGp;
  const amount = paid ? paidAmount(card, rulesGp) : rulesGp;
  const entry = settledEntry(facility, room, amount, paid, ctx);
  const now = ctx.deps.port.worldTime();
  const record = recordFor(room, {
    entryId: entry?.id ?? null,
    costGp: paid ? amount : 0,
    recruit: price.recruit,
    issuedAt: now,
    by: ctx.deps.port.userId(),
  });
  await bastion.update({
    ...ctx.deps.kit.waiveEarlier(bastion, facility.id, now),
    ...(entry ? { [`${flags}.${FLAG.ledger}.${entry.id}`]: entry } : {}),
    [`${flags}.${FLAG.orderRecords}.${facility.id}`]: record,
    [`${flags}.${FLAG.orderHolds}.${facility.id}`]: deletion(),
  });
  if (paid && !facility.system.progress.paid)
    await facility.update({ "system.progress.paid": true });
  await ctx.deps.kit.markOrdersTurn(bastion);
  if (hold.reason === "unlisted")
    await ctx.deps.kit.rememberAccepted(facility, room, ctx.deps);
  if (card && entry) await linkCard(card, entry.id, paid, ctx);
  return true;
}

/**
 * dnd5e's card now names its entry; a paid one says paid. The books are
 * written by then, so a card that can't be linked is logged, and the
 * decision still counts as done.
 */
async function linkCard(
  card: OrderCard,
  entryId: string,
  paid: boolean,
  ctx: AdoptCtx,
): Promise<void> {
  const message = ctx.deps.messages().find((m) => m.id === card.id);
  try {
    await message?.update({
      ...(paid ? { "system.costs.paid": true } : {}),
      [`${flags}.${FLAG.ledgerId}`]: entryId,
    });
  } catch (error: unknown) {
    ctx.deps.onError(error);
  }
}

/** Owner pays: what Accept does, then the card is linked to the entry. */
async function ownerPays(
  held: Held,
  card: OrderCard | undefined,
  ctx: AdoptCtx,
): Promise<boolean> {
  const answer = await ctx.deps.kit.acceptHeld(held, ctx.deps);
  if (!answer.ok || answer.value !== "accepted") return false;
  const entryId = orderRecordOf(held.bastion, held.facility.id)?.entryId;
  if (card && entryId) await linkCard(card, entryId, false, ctx);
  return true;
}

export async function applyOrder(
  ctx: AdoptCtx,
  decision: {
    readonly facilityId: string;
    readonly order: string;
    readonly choice: Exclude<OrderChoice, "later">;
  },
): Promise<boolean> {
  const facility = ctx.character.items.get(decision.facilityId);
  if (!isFacility(facility)) return false;
  // The room runs something else than the GM saw: decide it again.
  if (facility.system.progress.order !== decision.order) return false;
  const hold = holdOf(ctx.bastion, facility.id);
  if (!hold) return false;
  const held: Held = {
    character: ctx.character,
    facility,
    bastion: ctx.bastion,
  };
  if (decision.choice === "reset") {
    await ctx.deps.kit.resetHeld(held, ctx.deps);
    return true;
  }
  const cards = orderCardsOf(
    ctx.character,
    ctx.deps.messages(),
    ctx.deps.canUserManage,
  );
  const card = runningCard(cards, facility.id, facility.system.progress.order);
  if (decision.choice === "owner") return ownerPays(held, card, ctx);
  return settle(held, hold, decision.choice === "paid", card, ctx);
}
