import { cancelRefusal, refundByDefault } from "../domain/order-cancel.ts";
import { absentRefusal } from "../domain/turn-mode.ts";
import { isRunning } from "../domain/room-order.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { cancelBooks, entryOf } from "./order-cancel-books.ts";
import { cardOf, clearFacility, markCancelled } from "./order-cancel-room.ts";
import type { OrderChange } from "./order-change-read.ts";
import { roomOrderOf } from "./order-facts.ts";
import type { FoundryPort } from "./port.ts";
import { orderRecordOf } from "./room-store.ts";
import type { OrderKit } from "./order-kit.ts";
import type { ModuleSettings } from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * Cancelling an order (docs/PLAN-PLAY-FIXES.md 6), on the active GM's
 * client, in the character's queue: everything is read again here, who
 * may cancel is checked, then the books, the facility and the card. A
 * second cancel finds the room idle and refuses.
 */
export interface OrderChangeDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  readonly gm: GmStateStore;
  /** The chat's messages, to find the order's card. */
  readonly messages: () => readonly ChatMessageDocument[];
  readonly kit: OrderKit;
  /** A GM's lock of an open Maintain, which rolls its event (the entry's). */
  readonly lockMaintain: (character: ActorDocument) => Promise<boolean>;
  /** A cancelled Empower's rite off whoever has it, from the GM's chunk. */
  readonly dropRite: (
    facility: FacilityItem,
    port: FoundryPort,
  ) => Promise<void>;
}

/** What the asking client is told: the gold that went back. */
export interface CancelResult {
  readonly gold: number;
}

function absentOf(owned: Owned, deps: OrderChangeDeps) {
  const presence = deps.kit.presenceOf(owned.bastion, { gm: deps.gm });
  const absent = absentRefusal(presence);
  return absent ? { absent } : {};
}

export async function cancelOrder(
  owned: Owned,
  change: OrderChange,
  caller: Caller,
  deps: OrderChangeDeps,
): Promise<GmAnswer> {
  const facility = owned.character.items.get(change.facilityId ?? "");
  if (!isFacility(facility)) return refused("missing");
  const record = orderRecordOf(owned.bastion, facility.id);
  const room = roomOrderOf(facility);
  const refusal = cancelRefusal({
    isGM: caller.isGM,
    changeOrders: deps.settings().changeOrders,
    running: isRunning(room),
    ...(record ? { record } : {}),
    ...absentOf(owned, deps),
  });
  if (refusal) return refused(refusal);
  const entry = entryOf(owned.bastion, facility.id, record);
  // An open order has made no progress: its owner always gets it all back.
  const refund =
    !caller.isGM ||
    (change.refund ?? refundByDefault(facility.system.progress.value));
  const gold = await cancelBooks(
    owned,
    { facility, order: room.order, record, refund },
    { now: deps.port.worldTime(), gm: deps.gm, kit: deps.kit },
  );
  await clearFacility(facility, room.order, record, room);
  if (room.order === "empower") await deps.dropRite(facility, deps.port);
  const card = cardOf(deps.messages(), record?.messageId, entry?.id);
  await markCancelled(card, caller.isGM, gold);
  const result: CancelResult = { gold };
  return { ok: true, value: result };
}
