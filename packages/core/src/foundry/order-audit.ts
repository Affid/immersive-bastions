import { MODULE_ID } from "../constants.ts";
import { createEntry } from "../domain/ledger.ts";
import { auditRoom, type HoldReason } from "../domain/order-hold.ts";
import { recordFor } from "../domain/order-record.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import type { RoomOrder } from "../domain/room-order.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { awaitingCardData } from "./chat.ts";
import { FLAG } from "./flags.ts";
import type { GmAction } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { holdCardData } from "./hold-card.ts";
import { roomOrderOf } from "./order-facts.ts";
import { markOrdersTurn } from "./turn-engine.ts";
import {
  capsRefuse,
  priceByRules,
  recruitPrice,
  type PriceDeps,
} from "./record-price.ts";
import {
  clearHold,
  clearOrderRecord,
  holdOf,
  orderRecordOf,
  setHold,
  setOrderRecord,
} from "./room-store.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The check before each advance and at the GM's login (docs/PLAN.md 8.2,
 * choice C7): every running order must match what the GM's client
 * recorded. A costly order it never recorded, or one changed since,
 * stops making progress until a GM accepts or resets it.
 */

export interface AuditDeps extends PriceDeps {
  /** The GMs, who get the hold cards. */
  readonly gmIds: () => readonly string[];
}

interface RoomPrice {
  /** The rules' price; null when they have none or the recruit fails. */
  readonly costGp: number | null;
  readonly recruit: RecruitChoice | null;
  readonly capsRefused: boolean;
}

async function priceRoom(
  facility: FacilityItem,
  room: RoomOrder,
  deps: AuditDeps,
): Promise<RoomPrice> {
  const capsRefused = capsRefuse(facility, room, deps);
  const recruit = await recruitPrice(facility, room, deps.port);
  if (!recruit) return { costGp: null, recruit: null, capsRefused };
  const choices = {
    buyBaseItem: false,
    ...(recruit.gp === undefined ? {} : { recruitGp: recruit.gp }),
  };
  const priced = await priceByRules(room, choices, 0, deps);
  return {
    costGp: priced.unpriced ? null : priced.costGp,
    recruit: recruit.choice,
    capsRefused,
  };
}

async function holdRoom(
  facility: FacilityItem,
  bastion: ActorDocument,
  reason: HoldReason,
  costGp: number,
  deps: AuditDeps,
): Promise<void> {
  const hold = { reason, costGp, at: deps.port.worldTime() };
  await setHold(bastion, facility.id, hold);
  await deps.port.createChatMessage(
    holdCardData(facility, hold, deps.port, deps.gmIds()),
  );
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
  });
  if (quick.kind === "idle") {
    if (record) await clearOrderRecord(bastion, facility.id);
    if (held) await clearHold(bastion, facility.id);
    return;
  }
  if (quick.kind !== "hold") return;
  const price = await priceRoom(facility, room, deps);
  const verdict = auditRoom({ room, record, held, ...price });
  if (verdict.kind === "record") {
    await markOrdersTurn(bastion);
    await setOrderRecord(
      bastion,
      facility.id,
      recordFor(room, {
        entryId: null,
        costGp: 0,
        recruit: price.recruit,
        issuedAt: deps.port.worldTime(),
        by: deps.port.userId(),
      }),
    );
  } else if (verdict.kind === "hold")
    await holdRoom(facility, bastion, verdict.reason, price.costGp ?? 0, deps);
}

/** Checks a character's running orders; on the active GM's client. */
export async function auditBastion(
  character: ActorDocument,
  deps: AuditDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  for (const item of character.items.filter(isFacility))
    await auditFacility(item as FacilityItem, bastion, deps);
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

interface Held {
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

/** Accept: the room's order is recorded at the rules' price, to be paid. */
async function accept(held: Held, deps: AuditDeps): Promise<GmAnswer> {
  const { facility, bastion } = held;
  const room = roomOrderOf(facility);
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
    ...(entry ? { [`${flags}.${FLAG.ledger}.${entry.id}`]: entry } : {}),
    [`${flags}.${FLAG.orderRecords}.${facility.id}`]: record,
    [`${flags}.${FLAG.orderHolds}.-=${facility.id}`]: null,
  });
  await markOrdersTurn(bastion);
  if (entry)
    await deps.port.createChatMessage(awaitingCardData(facility, entry, deps));
  return { ok: true, value: "accepted" };
}

/** Reset: the room's order is cleared, and with it the hold. */
async function reset(held: Held): Promise<GmAnswer> {
  const { facility, bastion } = held;
  await facility.update({
    "system.progress.value": 0,
    "system.progress.max": null,
    "system.progress.order": "",
    "system.craft.item": null,
  });
  const flags = `flags.${MODULE_ID}`;
  await bastion.update({
    [`${flags}.${FLAG.orderRecords}.-=${facility.id}`]: null,
    [`${flags}.${FLAG.orderHolds}.-=${facility.id}`]: null,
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
      key: held.bastion.id,
      run: () => {
        if (!holdOf(held.bastion, held.facility.id))
          return Promise.resolve(refused("missing"));
        return how === "accept" ? accept(held, deps) : reset(held);
      },
    };
  };
}
