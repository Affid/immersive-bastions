import { MODULE_ID } from "../constants.ts";
import { cancelSystemUpdate, type CancelRoom } from "../domain/order-cancel.ts";
import type { OrderRecord } from "../domain/order-record.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { ChatMessageDocument, FacilityItem } from "./types.ts";

/**
 * What a cancel gives back to the facility (docs/PLAN-PLAY-FIXES.md 6),
 * in one update: dnd5e's progress cleared as its completion leaves a
 * room, a craft's item and a trade's deal cleared, sold livestock back,
 * a recruit's choice dropped and a Garden's types from before its Change.
 * Then the order's card is marked cancelled, so its buttons go.
 */
const F = `flags.${MODULE_ID}`;
const MAX_LIVESTOCK = 100;

function livestockOf(facility: FacilityItem): readonly string[] {
  const trade = facility.system.trade as
    { readonly creatures?: { readonly value?: unknown } } | undefined;
  const value = trade?.creatures?.value;
  return Array.isArray(value)
    ? value
        .filter((u): u is string => typeof u === "string")
        .slice(0, MAX_LIVESTOCK)
    : [];
}

function cancelRoom(
  facility: FacilityItem,
  order: string,
  record: OrderRecord | undefined,
  room: RoomOrder,
): CancelRoom {
  const trade = record?.trade ?? room.trade;
  return {
    order,
    ...(trade
      ? { trade: { operation: trade.operation, creatures: trade.creatures } }
      : {}),
    creatures: livestockOf(facility),
  };
}

function gardenBack(
  facility: FacilityItem,
  order: string,
  record: OrderRecord | undefined,
): Readonly<Record<string, unknown>> {
  if (order !== "change" || !record?.gardenBefore) return {};
  return {
    [`${F}.${FLAG.gardenTypes}`]: record.gardenBefore,
    ...(flag(facility, FLAG.gardenBefore) === undefined
      ? {}
      : { [`${F}.${FLAG.gardenBefore}`]: deletion() }),
  };
}

/** The facility's update: the order gone and what it changed put back. */
export async function clearFacility(
  facility: FacilityItem,
  order: string,
  record: OrderRecord | undefined,
  room: RoomOrder,
): Promise<void> {
  const recruit = flag(facility, FLAG.recruit) !== undefined;
  await facility.update({
    ...cancelSystemUpdate(cancelRoom(facility, order, record, room)),
    ...(recruit ? { [`${F}.${FLAG.recruit}`]: deletion() } : {}),
    ...gardenBack(facility, order, record),
  });
}

/** The order's card: the record's, else the one that holds its entry. */
export function cardOf(
  messages: readonly ChatMessageDocument[],
  messageId: string | undefined,
  entryId: string | undefined,
): ChatMessageDocument | undefined {
  const byId = messageId ? messages.find((m) => m.id === messageId) : undefined;
  if (byId || !entryId) return byId;
  return messages.find(
    (m) => m.type === "bastionOrder" && flag(m, FLAG.ledgerId) === entryId,
  );
}

/** Marks the card cancelled: by a GM or the owner, and the gold refunded. */
export async function markCancelled(
  card: ChatMessageDocument | undefined,
  gm: boolean,
  gold: number,
): Promise<void> {
  await card?.update({ [`${F}.${FLAG.cancelled}`]: { gm, gold } });
}
