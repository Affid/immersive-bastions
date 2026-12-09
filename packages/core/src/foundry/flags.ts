import { MODULE_ID } from "../constants.ts";
import type { ItemResult, LockedBatch } from "../domain/completion.ts";
import type { Ledger, LedgerEntry, LedgerStatus } from "../domain/ledger.ts";
import {
  NEW_TURN,
  PRESENT,
  type Presence,
  type TurnMode,
  type TurnRecord,
} from "../domain/turn-mode.ts";
import { START_TURN, type TurnState } from "../domain/turns.ts";
import { readVisits, type Visits } from "../domain/visit-read.ts";
import type { FlagDocument } from "./types.ts";

/** Bumped when stored data changes shape; migrations key off it. */
export const SCHEMA_VERSION = 2;

export const FLAG = {
  schemaVersion: "schemaVersion",
  /** On a character: the id of its bastion actor. */
  bastionActor: "bastionActor",
  /** On a bastion actor: the uuid of the character that owns it. */
  owner: "ownerUuid",
  /** On a bastion actor's container: the uuid of its facility. */
  facility: "facilityUuid",
  /** On a bastion actor's container: the general storage. */
  general: "general",
  /** Schema 1, on a facility: an order waits for payment (now the ledger). */
  awaitingPayment: "awaitingPayment",
  /** Schema 1, on a facility: locked results (now `lockedResults`). */
  lockedBatch: "lockedBatch",
  /** Schema 1, on a facility: undelivered results (now `deliveries`). */
  pendingDeliveries: "pendingDeliveries",
  /** On a bastion actor: finished results waiting for payment, by room. */
  lockedResults: "lockedResults",
  /** On a bastion actor: results not yet delivered, by room and key. */
  deliveries: "deliveries",
  /** On a bastion actor: what the GM recorded of each room's order. */
  orderRecords: "orderRecords",
  /** On a bastion actor: rooms held until a GM accepts or resets them. */
  orderHolds: "orderHolds",
  ledger: "ledger",
  turn: "turn",
  /** On a bastion actor: this turn's mode, event and neglect count. */
  turnRecord: "turnRecord",
  /** On a bastion actor: an event waits for the GM's client to roll it. */
  eventPending: "eventPending",
  /** On a bastion actor: where the owner is. */
  presence: "presence",
  /** On a bastion actor: guests that change attacks. */
  guests: "guests",
  /** On a bastion actor: the shared actor its defenders refer to. */
  defenderActor: "defenderActor",
  /** On a bastion actor: the shared actor of its Necropolis's undead. */
  undeadActor: "undeadActor",
  /** On a bastion actor: undead defenders coming back, by room. */
  undeadReturns: "undeadReturns",
  /** On a bastion actor: the Teleportation Circle's visiting casters, by room. */
  visits: "visits",
  /** On a bastion actor: rooms whose visitor an attack sent away. */
  departed: "departed",
  /** On a bastion actor: events waiting for the owner's answer, by id. */
  eventChoices: "eventChoices",
  /** On a bastion actor: true while Inner Peace waits for the next event. */
  innerPeace: "innerPeace",
  /** On a facility: auto-staffing filled it once; logins leave it alone. */
  staffed: "staffed",
  /** On a staff actor: "hireling", "defender", "lieutenant", "creature" or "army". */
  role: "role",
  /** On a staff actor: "departed" (dismissed) or "dead". */
  status: "status",
  /** On a Menagerie creature: false when its owner keeps it out of attacks. */
  defends: "defends",
  /** On a Menagerie or War Room: what its recruit order brings in. */
  recruit: "recruit",
  /** On a Guildhall: its guild, one of `GUILDS`; owners write it. */
  guild: "guild",
  /** On a lore room: the owner's note for its research order (8.6). */
  researchNote: "researchNote",
  /** On a bastion actor: research waiting for the GM, by id (8.6). */
  researchRequests: "researchRequests",
  /** On a training card: the training choice it is about. */
  trainingId: "trainingId",
  /** On a research card: the request it is about. */
  requestId: "requestId",
  /** On a bastion actor: the id of the character's lore journal. */
  loreJournal: "loreJournal",
  /** On a Training Area: its trainer; owners write it. */
  trainer: "trainer",
  /** On a Pub: its drinks on tap, `{ value, turn }`; owners write it. */
  drinks: "drinks",
  /** On an Archive: its reference books; owners write it. */
  books: "books",
  /** On a Workshop: its artisan's tools; owners write it (M6 part 4). */
  workshopTools: "workshopTools",
  /** On a Garden: its type, two when Vast; owners write it (M6 part 4). */
  gardenTypes: "gardenTypes",
  /** On a Garden: its Change order's new type while being issued. */
  gardenChange: "gardenChange",
  /** On a Garden: its types before its last Change. */
  gardenBefore: "gardenBefore",
  /** On an order's card: `{ gm, gold }` once cancelled. */
  cancelled: "cancelled",
  /** On a bastion actor: Training Areas' finished Empower, by id. */
  trainings: "trainings",
  /** On a bastion actor: the drinks each Pub poured this turn, by room. */
  poured: "poured",
  /** On a bastion actor: the owner's Fortify Self under way. */
  meditation: "meditation",
  /** On a character's effect: the benefit it is, `{ slot, bastionId }`. */
  benefit: "benefit",
  /** On a charm or Theater die the module gave: what it is (M6 part 3). */
  restItem: "restItem",
  /** On a bastion actor: once-per-long-rest benefits taken. */
  restMarks: "restMarks",
  /** On a bastion actor: the Observatory's charms to pick, by id. */
  gifts: "gifts",
  /** On a bastion actor: the Theater's contributors to name, by id. */
  theater: "theater",
  /** On an Observatory's card: the charm choice it is about. */
  giftId: "giftId",
  /** On a Theater's card: the contributors' choice it is about. */
  theaterId: "theaterId",
  /** On a Sanctum: whom its Fortifying Rites are for; owners write it. */
  beneficiary: "beneficiary",
  /** On a character's effect: a Sanctum's or Demiplane's rites. */
  rite: "rite",
  /** On a War Room: its army, `{ actorId, guards, horses }`. */
  army: "army",
  /** On a bastion actor: the hirelings left for neglect. */
  abandoned: "abandoned",
  /** On a bastion actor: staff the adoption wizard linked, by actor id. */
  adoptedStaff: "adoptedStaff",
  /** On a staff actor: linked by the adoption wizard; never deleted. */
  adopted: "adopted",
  /** On a bastion actor: who was in its slots when the module met it. */
  metStaff: "metStaff",
  /** On a scene region: the uuid of the facility it is the room of. */
  room: "facilityUuid",
  /** On a scene region: the room's presets, by state. */
  presets: "presets",
  /** On a scene region: the preset state it last showed. */
  presetApplied: "presetApplied",
  /** On a tile, light, sound, wall or drawing: the id presets find it by. */
  tag: "tag",
  /** On a delivered item: what it was made from, for stacking. */
  source: "sourceUuid",
  /** On an order card: its ledger entry. */
  ledgerId: "ledgerId",
  /** On an event card: the open choice its buttons answer. */
  choiceId: "choiceId",
  /** On an order card: the GM's client recorded it. */
  recorded: "recorded",
  /** On the module's own chat messages: what kind they are. */
  card: "card",
  /** On a Manifest Zone: its plane; owners write it. */
  plane: "plane",
  /** On an Agency or a Zone after a Travel: its next order settles it. */
  unsettled: "unsettled",
  /** On a Museum: its treasures' origins; owners write it. */
  origins: "origins",
  /** On a bastion actor: the owner's study of a Museum's treasure. */
  study: "study",
  /** On a Dragonmark Outpost: its house; owners write it. */
  house: "house",
  /** On a Dragonmark Outpost: the renown House Favor was used at. */
  favorAt: "favorAt",
  /** On a Dragonmark Outpost: its +1 renown was given. */
  renownGiven: "renownGiven",
} as const;

export function flag(doc: Pick<FlagDocument, "getFlag">, key: string): unknown {
  return doc.getFlag(MODULE_ID, key);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const STATUSES: readonly LedgerStatus[] = [
  "awaiting",
  "locked",
  "paid",
  "waived",
  "forfeited",
  "refunded",
  "declined",
  "cancelled",
];

function isEntry(value: unknown): value is LedgerEntry {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.facilityId === "string" &&
    Number.isInteger(value.amountGp) &&
    (value.amountGp as number) >= 0 &&
    STATUSES.includes(value.status as LedgerStatus) &&
    typeof value.createdAt === "number"
  );
}

/** The ledger in a document's flags; malformed entries are left out. */
export function readLedger(doc: FlagDocument): Ledger {
  const stored = flag(doc, FLAG.ledger);
  if (!isRecord(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).filter(([, v]) => isEntry(v)),
  ) as Ledger;
}

export function readTurn(doc: FlagDocument): TurnState {
  const stored = flag(doc, FLAG.turn);
  if (
    isRecord(stored) &&
    typeof stored.index === "number" &&
    (typeof stored.lastTurnAt === "number" || stored.lastTurnAt === null)
  )
    return { index: stored.index, lastTurnAt: stored.lastTurnAt };
  return START_TURN;
}

/** The most of one item a single delivery may hold. */
export const MAX_QUANTITY = 10_000;
const ITEM_UUID = /^(Compendium|Item|Actor)\./;

function isItemResult(value: unknown): value is ItemResult {
  return (
    isRecord(value) &&
    typeof value.uuid === "string" &&
    ITEM_UUID.test(value.uuid) &&
    Number.isSafeInteger(value.quantity) &&
    (value.quantity as number) >= 1 &&
    (value.quantity as number) <= MAX_QUANTITY
  );
}

/** Far more kinds of item than one order makes; more is a forged list. */
export const MAX_ITEM_RESULTS = 50;

/** Items from stored data; anything malformed, or past the cap, is left out. */
export function readItemResults(value: unknown): readonly ItemResult[] {
  return Array.isArray(value)
    ? value
        .slice(0, MAX_ITEM_RESULTS)
        .filter(isItemResult)
        .map((i) => ({ uuid: i.uuid, quantity: i.quantity }))
    : [];
}

/** Locked results from stored data; none when malformed. */
export function readLockedValue(stored: unknown): LockedBatch | undefined {
  if (
    !isRecord(stored) ||
    typeof stored.ledgerId !== "string" ||
    typeof stored.completedAt !== "number"
  )
    return undefined;
  return {
    items: readItemResults(stored.items),
    ledgerId: stored.ledgerId,
    completedAt: stored.completedAt,
  };
}

export interface ProgressSnapshot {
  readonly value: number;
  readonly max: number | null;
  readonly order: string;
}

/** A finished order's results, kept until they're delivered or locked. */
export interface PendingDelivery {
  readonly key: string;
  readonly order: string;
  readonly items: readonly ItemResult[];
  readonly gold: number;
  readonly completedAt: number;
  /** The facility's progress before the turn, to tell a saved reset. */
  readonly before: ProgressSnapshot;
  /** The progress reset is saved; until then the order may not be done. */
  readonly confirmed: boolean;
  /** How many of the items were delivered already. */
  readonly delivered: number;
}

function isSnapshot(value: unknown): value is ProgressSnapshot {
  return (
    isRecord(value) &&
    typeof value.value === "number" &&
    (typeof value.max === "number" || value.max === null) &&
    typeof value.order === "string"
  );
}

/** Far above any real delivery; more is a forged record. */
const MAX_GOLD = 10_000_000;

function readPending(key: string, value: unknown): PendingDelivery | undefined {
  if (
    !isRecord(value) ||
    typeof value.order !== "string" ||
    typeof value.completedAt !== "number" ||
    !isSnapshot(value.before)
  )
    return undefined;
  const gold = Number.isFinite(value.gold)
    ? Math.min(MAX_GOLD, Math.max(0, Math.floor(value.gold as number)))
    : 0;
  const delivered = Number.isSafeInteger(value.delivered)
    ? (value.delivered as number)
    : 0;
  return {
    key,
    order: value.order,
    items: readItemResults(value.items),
    gold,
    completedAt: value.completedAt,
    before: value.before,
    confirmed: value.confirmed === true,
    delivered,
  };
}

/** Far more finished orders than wait in one room; more is forged. */
export const MAX_PENDING_RECORDS = 20;

/** Delivery records keyed by completion key, from stored data; capped. */
export function readPendingValues(stored: unknown): readonly PendingDelivery[] {
  if (!isRecord(stored)) return [];
  const entries = Object.entries(stored).slice(0, MAX_PENDING_RECORDS);
  return entries.flatMap(([key, value]) => {
    const pending = readPending(key, value);
    return pending ? [pending] : [];
  });
}

const MODES: readonly TurnMode[] = ["undecided", "orders", "maintain"];

export function readTurnRecord(doc: FlagDocument): TurnRecord {
  const stored = flag(doc, FLAG.turnRecord);
  if (!isRecord(stored)) return NEW_TURN;
  return {
    mode: MODES.includes(stored.mode as TurnMode)
      ? (stored.mode as TurnMode)
      : "undecided",
    eventRolled: stored.eventRolled === true,
    idleTurns: Number.isSafeInteger(stored.idleTurns)
      ? Math.max(0, stored.idleTurns as number)
      : 0,
    travel: stored.travel === true,
  };
}

export function readPresence(doc: FlagDocument): Presence {
  const stored = flag(doc, FLAG.presence);
  if (!isRecord(stored)) return PRESENT;
  return {
    away: stored.away === true,
    canCommunicate: stored.canCommunicate === true,
    outOfCommission: stored.outOfCommission === true,
  };
}

/** More mercenaries than this is a forged flag, not a story. */
const MAX_MERCENARIES = 20;

export interface Guests {
  /** Mercenaries: extra defenders that need no facility. */
  readonly mercenaries: number;
  /** A friendly monster: the next attack costs no defenders. */
  readonly monster: boolean;
}

export function readGuests(doc: FlagDocument): Guests {
  const stored = flag(doc, FLAG.guests);
  if (!isRecord(stored)) return { mercenaries: 0, monster: false };
  const mercenaries = Number.isSafeInteger(stored.mercenaries)
    ? Math.min(MAX_MERCENARIES, Math.max(0, stored.mercenaries as number))
    : 0;
  return { mercenaries, monster: stored.monster === true };
}

/** The casters visiting a bastion, by room, checked. */
export function readBastionVisits(doc: FlagDocument): Visits {
  return readVisits(flag(doc, FLAG.visits));
}
