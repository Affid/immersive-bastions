import { MODULE_ID } from "../constants.ts";
import { createEntry, transition, type LedgerEntry } from "../domain/ledger.ts";
import type { Corrections } from "../domain/order-cost.ts";
import { auditRoom, type OrderHold } from "../domain/order-hold.ts";
import { recordFor } from "../domain/order-record.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { awaitingCardData } from "./chat.ts";
import { peaceCharge } from "./inner-peace-charge.ts";
import { FLAG } from "./flags.ts";
import type { GmAction } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { holdRoom } from "./hold-room.ts";
import { craftChoices, rememberKey } from "./room-craft-check.ts";
import { roomOrderOf } from "./order-facts.ts";
import { markOrdersTurn } from "./turn-engine.ts";
import {
  capsRefuse,
  craftRules,
  correctRoom,
  loadCraftItem,
  priceByRules,
  recruitChoices,
  recruitPrice,
  type PriceDeps,
} from "./record-price.ts";
import {
  clearHold,
  clearOrderRecord,
  holdOf,
  lockedOf,
  openOrderEntries,
  orderRecordOf,
  setOrderRecord,
} from "./room-store.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";
import { deletion } from "./deletion.ts";
import { forgetNote, researchNoteOf } from "./research-note.ts";
import { recordedBeneficiary, recordedTrainer } from "./mode-read.ts";
import { roomKind } from "../domain/room-kind.ts";
import { isTravel } from "../domain/khorvaire-rooms.ts";

/**
 * The check before each advance and at the GM's login (docs/PLAN.md 8.2,
 * choice C7): every running order must match what the GM's client
 * recorded. A costly order it never recorded, or one changed since,
 * stops making progress until a GM accepts or resets it.
 */

export interface AuditDeps extends PriceDeps {
  /** The GMs, who get the hold cards. */
  readonly gmIds: () => readonly string[];
  /** A room's check failed; the room is held and the error told here. */
  readonly onError: (error: unknown) => void;
  /** A recorded Empower's rite, put on its character (M6 part 3). */
  readonly rites?: (facility: FacilityItem, order: string) => Promise<void>;
  /** Accept on an unlisted item remembers it for rooms of the type. */
  readonly remember?: (key: string, subtype: string) => Promise<void>;
  /** Holds without cards, at a first meeting (docs/PLAN.md 8.10). */
  readonly quiet?: boolean;
}

export interface RoomPrice {
  /** The rules' price; null when they have none or the recruit fails. */
  readonly costGp: number | null;
  readonly recruit: RecruitChoice | null;
  readonly capsRefused: boolean;
  readonly unlisted: boolean;
  /** What the room needs set to follow the rules. */
  readonly corrections: Corrections;
}

export async function priceRoom(
  facility: FacilityItem,
  room: RoomOrder,
  deps: AuditDeps,
): Promise<RoomPrice> {
  const capsRefused = capsRefuse(facility, room, deps);
  const recruit = await recruitPrice(facility, room, deps.port);
  const rules = craftRules(facility, room, deps);
  const unlisted = rules.kind === "unlisted";
  if (!recruit)
    return {
      costGp: null,
      recruit: null,
      capsRefused,
      unlisted,
      corrections: {},
    };
  const choices = {
    buyBaseItem: false,
    ...recruitChoices(recruit),
    ...craftChoices(rules),
  };
  const priced = await priceByRules(room, choices, 0, deps);
  return {
    costGp: priced.unpriced ? null : priced.costGp,
    recruit: recruit.choice,
    capsRefused,
    unlisted,
    corrections: priced.corrections,
  };
}

/**
 * A free order found before an advance is recorded as it runs, a
 * livestock sale capped at the creatures' worth and a harvest set to the
 * rules' number first, as when the GM's client records an order it was
 * asked to.
 */
async function recordFree(
  facility: FacilityItem,
  bastion: ActorDocument,
  room: RoomOrder,
  price: RoomPrice,
  deps: AuditDeps,
): Promise<void> {
  const { salePrice, clearTrade, quantity } = price.corrections;
  const capped = await correctRoom(facility, room, {
    ...(salePrice === undefined ? {} : { salePrice }),
    ...(clearTrade ? { clearTrade } : {}),
    ...(quantity === undefined ? {} : { quantity }),
  });
  await markOrdersTurn(bastion, isTravel(roomKind(facility), room.order));
  await setOrderRecord(
    bastion,
    facility.id,
    recordFor(capped, {
      entryId: null,
      costGp: 0,
      recruit: price.recruit,
      note: researchNoteOf(facility, capped.order),
      trainer: recordedTrainer(facility, capped.order),
      beneficiary: recordedBeneficiary(facility, capped.order),
      issuedAt: deps.port.worldTime(),
      by: deps.port.userId(),
    }),
  );
  await forgetNote(facility);
  const charge = peaceCharge(facility, capped.order);
  if (Object.keys(charge).length > 0) await bastion.update(charge);
  await deps.rites?.(facility, capped.order);
}

async function auditFacility(
  facility: FacilityItem,
  bastion: ActorDocument,
  deps: AuditDeps,
): Promise<void> {
  const room = roomOrderOf(facility);
  const record = orderRecordOf(bastion, facility.id);
  const held = holdOf(bastion, facility.id) !== undefined;
  // Without a price first: most rooms are idle, held or as recorded.
  const quick = auditRoom({
    room,
    record,
    held,
    costGp: 1,
    capsRefused: false,
    unlisted: false,
  });
  if (quick.kind === "idle") {
    if (record) await clearOrderRecord(bastion, facility.id);
    if (held) await clearHold(bastion, facility.id);
    return;
  }
  if (quick.kind !== "hold") return;
  await loadCraftItem(room, deps.port);
  const price = await priceRoom(facility, room, deps);
  const verdict = auditRoom({ room, record, held, ...price });
  if (verdict.kind === "record")
    await recordFree(facility, bastion, room, price, deps);
  else if (verdict.kind === "hold")
    await holdRoom(
      facility,
      bastion,
      verdict.reason,
      price.costGp ?? 0,
      deps,
      verdict.reason === "unlisted" ? room.craftItem : null,
    );
}

/**
 * A room whose check threw is held, as never recorded, so it can't
 * advance unchecked; the hold itself is best effort.
 */
async function holdFailed(
  facility: FacilityItem,
  bastion: ActorDocument,
  error: unknown,
  deps: AuditDeps,
): Promise<void> {
  deps.onError(error);
  try {
    await holdRoom(facility, bastion, "failed", 0, deps);
  } catch (holdError: unknown) {
    deps.onError(holdError);
  }
}

/** Checks a character's running orders, each room on its own (GM). */
export async function auditBastion(
  character: ActorDocument,
  deps: AuditDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  for (const item of character.items.filter(isFacility)) {
    const facility = item as FacilityItem;
    try {
      await auditFacility(facility, bastion, deps);
    } catch (error: unknown) {
      await holdFailed(facility, bastion, error, deps);
    }
  }
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

export interface Held {
  readonly character: ActorDocument;
  readonly facility: FacilityItem;
  readonly bastion: ActorDocument;
}

function heldRoom(
  raw: Record<string, unknown>,
  deps: AuditDeps,
): Held | GmAnswer {
  const { characterUuid, facilityId } = raw;
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return refused("malformed");
  if (typeof facilityId !== "string" || !ID.test(facilityId))
    return refused("malformed");
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  const facility = character?.items.get(facilityId);
  const bastion = character
    ? findBastionActor(character, deps.port)
    : undefined;
  if (!character || !isFacility(facility) || !bastion)
    return refused("missing");
  return { character, facility, bastion };
}

/**
 * The room's earlier open order entries, waived in the same update as the
 * GM's decision, so the room is neither charged twice nor left waiting.
 * An entry that locked results still wait on stays for the owner to settle.
 */
export function waiveEarlier(
  bastion: ActorDocument,
  facilityId: string,
  now: number,
): Readonly<Record<string, LedgerEntry>> {
  const lockedId = lockedOf(bastion, facilityId)?.ledgerId;
  return Object.fromEntries(
    openOrderEntries(bastion, facilityId)
      .filter((e) => e.id !== lockedId)
      .map((e) => [
        `flags.${MODULE_ID}.${FLAG.ledger}.${e.id}`,
        transition(e, "waived", now),
      ]),
  );
}

/**
 * An item no tool list knows, accepted by a GM, is remembered for rooms
 * of this type first, so the check after the Accept finds it allowed.
 */
export async function rememberAccepted(
  facility: FacilityItem,
  room: RoomOrder,
  deps: AuditDeps,
): Promise<void> {
  if (!deps.remember || !room.craftItem) return;
  const key = rememberKey(deps.port.fromUuidSync(room.craftItem));
  if (key) await deps.remember(key, roomKind(facility));
}

/**
 * An unlisted hold is accepted only for the item it was made for, and
 * only while the limits don't refuse what the room runs now; else the
 * room stays held and the GM is told why.
 */
export function unlistedChange(
  facility: FacilityItem,
  room: RoomOrder,
  hold: OrderHold,
  deps: AuditDeps,
): string | undefined {
  if (room.craftItem !== hold.craftItem) return "item-changed";
  return capsRefuse(facility, room, deps) ? "caps-now" : undefined;
}

/** Accept: the room's order is recorded at the rules' price, to be paid. */
export async function acceptHeld(
  held: Held,
  deps: AuditDeps,
): Promise<GmAnswer> {
  const { facility, bastion } = held;
  const room = roomOrderOf(facility);
  await loadCraftItem(room, deps.port);
  const hold = holdOf(bastion, facility.id);
  const unlisted = hold?.reason === "unlisted";
  const change = unlisted
    ? unlistedChange(facility, room, hold, deps)
    : undefined;
  if (change) return { ok: true, value: change };
  const price = await priceRoom(facility, room, deps);
  const costGp = price.costGp ?? holdOf(bastion, facility.id)?.costGp ?? 0;
  const now = deps.port.worldTime();
  const entry =
    costGp > 0
      ? createEntry({
          id: deps.port.randomId(),
          facilityId: facility.id,
          source: "order",
          order: room.order,
          amountGp: costGp,
          status: "awaiting",
          createdAt: now,
        })
      : undefined;
  const record = recordFor(room, {
    entryId: entry?.id ?? null,
    costGp,
    recruit: price.recruit,
    issuedAt: now,
    by: deps.port.userId(),
  });
  const flags = `flags.${MODULE_ID}`;
  await bastion.update({
    ...waiveEarlier(bastion, facility.id, now),
    ...(entry ? { [`${flags}.${FLAG.ledger}.${entry.id}`]: entry } : {}),
    [`${flags}.${FLAG.orderRecords}.${facility.id}`]: record,
    [`${flags}.${FLAG.orderHolds}.${facility.id}`]: deletion(),
  });
  await markOrdersTurn(bastion);
  // After the books, so a failed update leaves nothing remembered.
  if (unlisted) await rememberAccepted(facility, room, deps);
  if (entry)
    await deps.port.createChatMessage(awaitingCardData(facility, entry, deps));
  return { ok: true, value: "accepted" };
}

/** Reset: the room's order is cleared, and with it the hold. */
export async function resetHeld(
  held: Held,
  deps: AuditDeps,
): Promise<GmAnswer> {
  const { facility, bastion } = held;
  await facility.update({
    "system.progress.value": 0,
    "system.progress.max": null,
    "system.progress.order": "",
    "system.craft.item": null,
  });
  const flags = `flags.${MODULE_ID}`;
  await bastion.update({
    ...waiveEarlier(bastion, facility.id, deps.port.worldTime()),
    [`${flags}.${FLAG.orderRecords}.${facility.id}`]: deletion(),
    [`${flags}.${FLAG.orderHolds}.${facility.id}`]: deletion(),
  });
  return { ok: true, value: "reset" };
}

/** A GM's answer to a hold card. */
export function holdAction(deps: AuditDeps): GmAction {
  return (raw, caller) => {
    if (typeof raw !== "object" || raw === null) return refused("malformed");
    const payload = raw as Record<string, unknown>;
    if (payload.how !== "accept" && payload.how !== "reset")
      return refused("malformed");
    if (!caller.isGM) return refused("forbidden");
    const held = heldRoom(payload, deps);
    if (!("facility" in held)) return held;
    const how = payload.how;
    return {
      key: held.character.uuid,
      run: () => {
        if (!holdOf(held.bastion, held.facility.id))
          return Promise.resolve(refused("missing"));
        return how === "accept"
          ? acceptHeld(held, deps)
          : resetHeld(held, deps);
      },
    };
  };
}
