import { cancelRefusal, refundByDefault } from "../domain/order-cancel.ts";
import { absentRefusal } from "../domain/turn-mode.ts";
import { isRunning } from "../domain/room-order.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned, OwnedDeps } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { cancelBooks } from "./order-cancel-books.ts";
import { cardOf, clearFacility, markCancelled } from "./order-cancel-room.ts";
import type { OrderChange } from "./order-change-read.ts";
import { roomOrderOf } from "./order-facts.ts";
import { entryOf, recordOf } from "./order-records.ts";
import type { FoundryPort } from "./port.ts";
import type { OrderKit } from "./order-change-wiring.ts";
import type { Serializer } from "./serial.ts";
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
 * may cancel is checked, then the facility, the books and the card. A
 * second cancel finds the room idle and refuses.
 */
export interface OrderChangeDeps extends OwnedDeps {
  readonly settings: () => ModuleSettings;
  readonly gm: GmStateStore;
  /** The chat's messages, to find the order's card. */
  readonly messages: () => readonly ChatMessageDocument[];
  readonly kit: OrderKit;
  /** The bastion's turn queue: Maintain's take back and lock, a cancel's books. */
  readonly serial: Serializer;
  readonly rollEvent: (character: ActorDocument) => Promise<unknown>;
  readonly onError: (error: unknown) => void;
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

/** Why an owner who can't reach the hirelings is refused; a GM never is. */
export function callerAbsent(
  owned: Owned,
  caller: Caller,
  deps: OrderChangeDeps,
): string | undefined {
  return caller.isGM ? undefined : absentOf(owned, deps).absent;
}

export async function cancelOrder(
  owned: Owned,
  change: OrderChange,
  caller: Caller,
  deps: OrderChangeDeps,
): Promise<GmAnswer> {
  const facility = owned.character.items.get(change.facilityId ?? "");
  if (!isFacility(facility)) return refused("missing");
  const record = recordOf(owned.bastion, facility.id);
  const room = roomOrderOf(facility);
  const refusal = cancelRefusal({
    isGM: caller.isGM,
    changeOrders: deps.settings().changeOrders,
    running: isRunning(room),
    progress: facility.system.progress.value,
    ...(record ? { record } : {}),
    ...absentOf(owned, deps),
  });
  if (refusal) return refused(refusal);
  const entry = entryOf(owned.bastion, facility.id, record);
  // An open order has made no progress: its owner always gets it all back.
  const refund =
    !caller.isGM ||
    (change.refund ?? refundByDefault(facility.system.progress.value));
  // The room first: if it can't be cleared, nothing is refunded and the
  // owner can try again; a refunded order never runs on.
  await clearFacility(facility, room.order, record, room);
  // The books in the bastion's turn queue, where a turn's close writes the
  // turn record this may set back to undecided.
  const gold = await deps.serial(owned.bastion.id, () =>
    cancelBooks(
      owned,
      { facility, order: room.order, record, refund },
      { now: deps.port.worldTime(), gm: deps.gm, kit: deps.kit },
    ),
  );
  if (room.order === "empower") await deps.dropRite(facility, deps.port);
  const card = cardOf(deps.messages(), record?.messageId, entry?.id);
  const by = { gm: caller.isGM, name: owned.character.name };
  await markCancelled(card, by, gold, deps.port);
  const result: CancelResult = { gold };
  return { ok: true, value: result };
}
