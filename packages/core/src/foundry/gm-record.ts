import { MODULE_ID } from "../constants.ts";
import { createEntry } from "../domain/ledger.ts";
import { recordFor } from "../domain/order-record.ts";
import {
  decideOnIssue,
  effectiveTiming,
  type IssueDecision,
} from "../domain/payment.ts";
import type { RecruitChoice } from "../domain/recruit.ts";
import { isRunning, type RoomOrder } from "../domain/room-order.ts";
import { isTravel, settlingOrder } from "../domain/khorvaire-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller, GmAction } from "./gm-handlers.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { roomOrderOf } from "./order-facts.ts";
import { holdRoom } from "./hold-room.ts";
import { craftChoices, type RoomVerdict } from "./room-craft-check.ts";
import { holdOf, openOrderEntries } from "./room-store.ts";
import { markOrdersTurn } from "./turn-engine.ts";
import {
  availableCopper,
  ownCoinsAllowed,
  payEntry,
  pursesFor,
  type PaymentDeps,
} from "./payments.ts";
import {
  capsRefuse,
  craftRules,
  correctRoom,
  loadCraftItem,
  priceByRules,
  recruitChoices,
  recruitPrice,
  rolledDays,
  typedCosts,
  type PriceDeps,
  type Priced,
  type RecruitPrice,
} from "./record-price.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
} from "./types.ts";
import { deletion } from "./deletion.ts";
import { peaceCharge } from "./inner-peace-charge.ts";
import { forgetNote, researchNoteOf } from "./research-note.ts";
import { recordedBeneficiary, recordedTrainer } from "./mode-read.ts";
import { goldText } from "./html.ts";

/**
 * The GM's client records an order a player issued (docs/PLAN.md 8.2):
 * checks who asks and the card, prices the order by the rules, brings the
 * room and the card back to those numbers, writes the ledger entry and
 * the order record in one update, then pays as the payment setting says.
 */
export const RECORD_ACTION = "recordOrder";

export interface RecordPayload {
  readonly characterUuid: string;
  readonly facilityId: string;
  readonly messageId: string;
  /** dnd5e's choice to buy a craft's base item: a choice, not an amount. */
  readonly buyBaseItem: boolean;
  /** A run replaying a planned order: priced by the rules even for a GM. */
  readonly replay: boolean;
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

export function readRecordPayload(raw: unknown): RecordPayload | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Record<string, unknown>;
  const ok =
    typeof p.characterUuid === "string" &&
    ACTOR_UUID.test(p.characterUuid) &&
    typeof p.facilityId === "string" &&
    ID.test(p.facilityId) &&
    typeof p.messageId === "string" &&
    ID.test(p.messageId);
  if (!ok) return undefined;
  return {
    characterUuid: p.characterUuid as string,
    facilityId: p.facilityId as string,
    messageId: p.messageId as string,
    buyBaseItem: p.buyBaseItem === true,
    replay: p.replay === true,
  };
}

export interface RecordDeps extends PaymentDeps, PriceDeps {
  readonly userOwns: (userId: string, actor: ActorDocument) => boolean;
  readonly message: (id: string) => ChatMessageDocument | undefined;
  /** A recorded Empower's rite, put on its character (M6 part 3). */
  readonly rites?: (facility: FacilityItem, order: string) => Promise<void>;
  /** The GMs, who get the card of an item no tool list knows. */
  readonly gmIds: () => readonly string[];
  /** The GM's state, whose turn count a record keeps. */
  readonly gm: GmStateStore;
}

export type RecordStatus = "free" | "paid" | "awaiting" | "deferred";

export interface RecordResult {
  readonly status: RecordStatus;
  readonly costGp: number;
  readonly days: number;
  /** The card's numbers were changed to the rules'. */
  readonly corrected: boolean;
  /** The owner's own coins were left out (away). */
  readonly purseOnly: boolean;
}

interface Issued {
  readonly character: ActorDocument;
  readonly facility: FacilityItem;
  readonly bastion: ActorDocument;
  readonly message: ChatMessageDocument;
  readonly room: RoomOrder;
  readonly caller: Caller;
  readonly payload: RecordPayload;
}

/** Why the card can't be recorded for this caller, if it can't. */
function cardRefusal(
  message: ChatMessageDocument | undefined,
  character: ActorDocument,
  caller: Caller,
): string | undefined {
  if (message?.type !== "bastionOrder") return "no-card";
  if (message.speaker.actor !== character.id) return "no-card";
  if (!caller.isGM && message.author?.id !== caller.id) return "forbidden";
  const recorded =
    flag(message, FLAG.recorded) === true ||
    flag(message, FLAG.ledgerId) !== undefined;
  return recorded ? "recorded" : undefined;
}

/** The room as the card's order left it; an instant enlarge has no days. */
function issuedRoom(
  facility: FacilityItem,
  message: ChatMessageDocument,
): RoomOrder | undefined {
  const order = (message.system as { order?: unknown }).order;
  if (typeof order !== "string") return undefined;
  const room = roomOrderOf(facility);
  if (room.order === order) return room;
  return order === "enlarge" && room.special ? { ...room, order } : undefined;
}

function resolveIssue(
  payload: RecordPayload,
  caller: Caller,
  deps: RecordDeps,
): Issued | GmAnswer {
  const character = deps.port.fromUuidSync(payload.characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return refused("missing");
  if (!caller.isGM && !deps.userOwns(caller.id, character))
    return refused("forbidden");
  const facility = character.items.get(payload.facilityId);
  if (!isFacility(facility)) return refused("missing");
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return refused("no-bastion");
  const message = deps.message(payload.messageId);
  const refusal = cardRefusal(message, character, caller);
  if (refusal || !message) return refused(refusal ?? "no-card");
  const room = issuedRoom(facility, message);
  if (!room) return refused("not-running");
  return { character, facility, bastion, message, room, caller, payload };
}

/** A refused order leaves the room idle again. */
async function clearRoom(facility: FacilityItem): Promise<void> {
  await facility.update({
    "system.progress.value": 0,
    "system.progress.max": null,
    "system.progress.order": "",
    "system.craft.item": null,
  });
}

/** A GM's own order, not a run's replay: the GM's numbers stand. */
const gmOwn = (issued: Issued): boolean =>
  issued.caller.isGM && !issued.payload.replay;

async function priceOf(
  issued: Issued,
  recruit: RecruitPrice,
  rules: RoomVerdict,
  deps: RecordDeps,
): Promise<Priced> {
  const typed = typedCosts(issued.message);
  if (gmOwn(issued))
    return {
      costGp: typed.gold,
      days: issued.room.days,
      corrections: {},
      unpriced: false,
    };
  const choices = {
    buyBaseItem: issued.payload.buyBaseItem,
    ...recruitChoices(recruit),
    ...craftChoices(rules),
  };
  const priced = await priceByRules(issued.room, choices, typed.gold, deps);
  return rolledDays(recruit.choice, priced, deps.port);
}

function decide(
  issued: Issued,
  priced: Priced,
  deps: RecordDeps,
): IssueDecision {
  const settings = deps.settings();
  const timing = priced.unpriced
    ? "gm"
    : effectiveTiming(settings.paymentTiming, issued.room.order);
  const purses = pursesFor(
    issued.character,
    issued.bastion,
    settings.awayPaysFromPurse,
  );
  return decideOnIssue({
    costGp: priced.costGp,
    timing,
    availableCopper: availableCopper(purses),
  });
}

/** The order that settles a room after a move (PLAN-KHORVAIRE-ROOMS.md 5). */
const settling = (facility: FacilityItem, order: string): boolean =>
  flag(facility, FLAG.unsettled) === true &&
  settlingOrder(roomKind(facility)) === order;

/** The entry and the order record, in one update of the bastion. */
async function writeRecord(
  issued: Issued,
  room: RoomOrder,
  priced: Priced,
  decision: IssueDecision,
  recruit: RecruitChoice | null,
  deps: RecordDeps,
): Promise<string | null> {
  const now = deps.port.worldTime();
  const entry =
    decision === "free"
      ? undefined
      : createEntry({
          id: deps.port.randomId(),
          facilityId: issued.facility.id,
          source: "order",
          order: room.order,
          amountGp: priced.costGp,
          status: decision === "defer" ? "locked" : "awaiting",
          createdAt: now,
        });
  const entryId = entry?.id ?? null;
  const record = recordFor(room, {
    entryId,
    costGp: priced.costGp,
    recruit,
    note: researchNoteOf(issued.facility, room.order),
    trainer: recordedTrainer(issued.facility, room.order),
    beneficiary: recordedBeneficiary(issued.facility, room.order),
    issuedAt: now,
    by: issued.caller.id,
    messageId: issued.message.id,
    // A run's order locks at issue: nobody saw it to change it.
    ...(issued.payload.replay ? { lockedAt: now } : {}),
    turn: deps.gm.get(issued.bastion.id).turn,
    ...(settling(issued.facility, room.order) ? { settling: true } : {}),
  });
  const flags = `flags.${MODULE_ID}`;
  await issued.bastion.update({
    ...(entry ? { [`${flags}.${FLAG.ledger}.${entry.id}`]: entry } : {}),
    // An instant order runs nothing, so nothing to compare later.
    ...(isRunning(room)
      ? { [`${flags}.${FLAG.orderRecords}.${issued.facility.id}`]: record }
      : {}),
    // A new order replaces whatever the check before an advance held.
    [`${flags}.${FLAG.orderHolds}.${issued.facility.id}`]: deletion(),
    ...peaceCharge(issued.facility, room.order),
  });
  return entryId;
}

async function markCard(
  message: ChatMessageDocument,
  priced: Priced,
  entryId: string | null,
): Promise<void> {
  const flags = `flags.${MODULE_ID}`;
  await message.update({
    "system.costs.gold": priced.costGp,
    "system.costs.days": priced.days,
    [`${flags}.${FLAG.recorded}`]: true,
    ...(entryId ? { [`${flags}.${FLAG.ledgerId}`]: entryId } : {}),
  });
}

async function settle(
  issued: Issued,
  decision: IssueDecision,
  entryId: string | null,
  deps: RecordDeps,
): Promise<RecordStatus> {
  if (decision === "free" || !entryId) return "free";
  if (decision === "defer") return "deferred";
  if (decision !== "pay") return "awaiting";
  const outcome = await payEntry(issued.character, entryId, deps);
  return outcome === "settled" ? "paid" : "awaiting";
}

function tellGmUnpriced(
  issued: Issued,
  priced: Priced,
  deps: RecordDeps,
): void {
  if (!priced.unpriced) return;
  deps.port.notify(
    "warn",
    deps.port.localize(`${MODULE_ID}.orders.unpriced`, {
      facility: issued.facility.name,
      gold: goldText(priced.costGp),
    }),
  );
}

/**
 * The request as it stands once its turn in the queue comes, with the
 * room as it is now; or why it can't be recorded any more (the card
 * recorded, the room charged or changed meanwhile).
 */
function inQueue(queued: Issued): Issued | string {
  const { facility, message } = queued;
  // Two requests for one card record it once.
  const again = cardRefusal(message, queued.character, queued.caller);
  if (again) return again;
  // One open order entry per room: forged cards can't flood the ledger.
  if (openOrderEntries(queued.bastion, facility.id).length > 0) return "busy";
  const room = issuedRoom(facility, message);
  return room ? { ...queued, room } : "not-running";
}

/**
 * A craft no tool list knows isn't recorded: the room is held at the
 * rules' price, and the GMs get a card to accept or reset it (M6 part 4).
 */
async function holdUnlisted(
  issued: Issued,
  deps: RecordDeps,
): Promise<GmAnswer> {
  const { facility, bastion, room } = issued;
  const held = holdOf(bastion, facility.id);
  // The same item issued again keeps its card; a GM decides once.
  if (held?.reason === "unlisted" && held.craftItem === room.craftItem)
    return refused("unlisted");
  const choices = { buyBaseItem: issued.payload.buyBaseItem };
  // Never the typed gold: what the rules can't price holds at 0.
  const priced = await priceByRules(room, choices, 0, deps);
  const costGp = priced.unpriced ? 0 : priced.costGp;
  await holdRoom(facility, bastion, "unlisted", costGp, deps, room.craftItem);
  return refused("unlisted");
}

/** The turn marked as an Orders turn, and a helm's Travel's turn. */
const markTurn = (issued: Issued, order: string): Promise<void> =>
  markOrdersTurn(issued.bastion, isTravel(roomKind(issued.facility), order));

async function recordIssue(
  queued: Issued,
  deps: RecordDeps,
): Promise<GmAnswer> {
  const issued = inQueue(queued);
  if (typeof issued === "string") return refused(issued);
  const { facility, room } = issued;
  const typed = typedCosts(issued.message);
  await loadCraftItem(room, deps.port);
  if (capsRefuse(facility, room, deps)) {
    await clearRoom(facility);
    return refused("caps");
  }
  const recruit = await recruitPrice(facility, room, deps.port);
  if (!recruit) {
    await clearRoom(facility);
    return refused("bad-recruit");
  }
  const rules = craftRules(facility, room, deps);
  if (rules.kind === "unlisted" && !gmOwn(issued))
    return holdUnlisted(issued, deps);
  const priced = await priceOf(issued, recruit, rules, deps);
  const corrected = await correctRoom(facility, room, priced.corrections);
  const decision = decide(issued, priced, deps);
  const entryId = await writeRecord(
    issued,
    corrected,
    priced,
    decision,
    recruit.choice,
    deps,
  );
  await forgetNote(facility);
  await markTurn(issued, corrected.order);
  await markCard(issued.message, priced, entryId);
  const status = await settle(issued, decision, entryId, deps);
  // After the books: a rite that fails can't leave the order unpaid.
  await deps.rites?.(facility, corrected.order);
  tellGmUnpriced(issued, priced, deps);
  const result: RecordResult = {
    status,
    costGp: priced.costGp,
    days: priced.days,
    corrected: typed.gold !== priced.costGp || typed.days !== priced.days,
    purseOnly: !ownCoinsAllowed(
      issued.bastion,
      deps.settings().awayPaysFromPurse,
    ),
  };
  return { ok: true, value: result };
}

/** The GM's action: one request at a time per character. */
export function recordAction(deps: RecordDeps): GmAction {
  return (raw, caller) => {
    const payload = readRecordPayload(raw);
    if (!payload) return refused("malformed");
    const issued = resolveIssue(payload, caller, deps);
    if (!("character" in issued)) return issued;
    return {
      key: issued.character.uuid,
      run: () => recordIssue(issued, deps),
    };
  };
}
