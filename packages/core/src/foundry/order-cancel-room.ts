import { MODULE_ID } from "../constants.ts";
import { readGardenTypes } from "../domain/modes.ts";
import { cancelSystemUpdate, type CancelRoom } from "../domain/order-cancel.ts";
import type { OrderRecord } from "../domain/order-record.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ChatMessageDocument, FacilityItem } from "./types.ts";
import { goldText } from "./html.ts";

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

/**
 * A Garden's Change taken back: its types from before, which the change
 * keeps on the facility as it applies; one not applied yet changed none.
 */
function gardenBack(
  facility: FacilityItem,
  order: string,
): Readonly<Record<string, unknown>> {
  const before = flag(facility, FLAG.gardenBefore);
  if (order !== "change" || !Array.isArray(before)) return {};
  const pending = flag(facility, FLAG.gardenChange) !== undefined;
  const size = facility.system.size ?? "";
  return {
    ...(pending
      ? { [`${F}.${FLAG.gardenChange}`]: deletion() }
      : { [`${F}.${FLAG.gardenTypes}`]: readGardenTypes(before, size) }),
    [`${F}.${FLAG.gardenBefore}`]: deletion(),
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
    ...gardenBack(facility, order),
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

/**
 * Marks the card cancelled with its line, in the GM's words as a card's
 * text is: who cancelled, and the gold refunded. The entry shows it.
 */
export async function markCancelled(
  card: ChatMessageDocument | undefined,
  by: { readonly gm: boolean; readonly name: string },
  gold: number,
  port: Pick<FoundryPort, "localize">,
): Promise<void> {
  if (!card) return;
  const C = `${MODULE_ID}.cards.cancelled`;
  const who = by.gm
    ? port.localize(`${C}.gm`)
    : port.localize(`${C}.by`, { name: by.name });
  const refunded =
    gold > 0 ? port.localize(`${C}.gold`, { gold: goldText(gold) }) : "";
  await card.update({
    [`${F}.${FLAG.cancelled}`]: refunded ? `${who} ${refunded}` : who,
  });
}
