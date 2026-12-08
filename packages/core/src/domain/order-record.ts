/**
 * What the GM's client recorded when it accepted an order: what the room
 * ran, the cost it charged, and a recruit's choice. Kept on the bastion
 * actor, which only the GM writes, and compared with the room before each
 * advance. Read with limits like every flag.
 */
import { readRecruitChoice, type RecruitChoice } from "./recruit.ts";
import { readNote, type ResearchNote } from "./research.ts";
import {
  isGardenType,
  readBeneficiary,
  readTrainer,
  type Trainer,
} from "./modes.ts";
import {
  MAKES_ITEMS,
  sameTrade,
  type RoomOrder,
  type TradeState,
} from "./room-order.ts";

export interface OrderRecord {
  /** The ledger entry the cost went into; null for a free order. */
  readonly entryId: string | null;
  readonly order: string;
  readonly craftItem: string | null;
  readonly quantity: number;
  readonly buildingSize: string | null;
  /** The facility's size, which prices an enlarge; empty when unknown. */
  readonly size: string;
  readonly trade: TradeState | null;
  /** The room's days once the rules were applied. */
  readonly days: number;
  readonly costGp: number;
  readonly recruit: RecruitChoice | null;
  /** The owner's note for research at a lore room (8.6). */
  readonly note: ResearchNote | null;
  /** A Training Area's trainer when its Empower order was recorded. */
  readonly trainer: Trainer | null;
  /** A Sanctum's "Rites for" when its Empower order was recorded. */
  readonly beneficiary: string | null;
  /** World time when it was recorded. */
  readonly issuedAt: number;
  /** The user who issued it. */
  readonly by: string;
  /** World time it locked; open, and the owner's to change, until then. */
  readonly lockedAt?: number;
  /** The order's card, marked when the order is cancelled. */
  readonly messageId?: string;
  /** The bastion's turn count when it was issued. */
  readonly turn?: number;
  /** A Garden's types before its Change order, put back on a cancel. */
  readonly gardenBefore?: readonly string[];
}

/** What a record keeps past the room's order; absent when not known. */
type Later = Pick<
  OrderRecord,
  "lockedAt" | "messageId" | "turn" | "gardenBefore"
>;

export interface RecordExtra extends Later {
  readonly entryId: string | null;
  readonly costGp: number;
  readonly recruit: RecruitChoice | null;
  readonly note?: ResearchNote | null;
  readonly trainer?: Trainer | null;
  readonly beneficiary?: string | null;
  readonly issuedAt: number;
  readonly by: string;
}

export function recordFor(room: RoomOrder, extra: RecordExtra): OrderRecord {
  return {
    entryId: extra.entryId,
    order: room.order,
    craftItem: room.craftItem,
    quantity: room.quantity,
    buildingSize: room.buildingSize,
    size: room.size,
    trade: room.trade,
    days: room.days,
    costGp: extra.costGp,
    recruit: extra.recruit,
    note: extra.note ?? null,
    trainer: extra.trainer ?? null,
    beneficiary: extra.beneficiary ?? null,
    issuedAt: extra.issuedAt,
    by: extra.by,
    ...laterOf(extra),
  };
}

function laterOf(raw: Later): Later {
  const { lockedAt, messageId, turn, gardenBefore } = raw;
  return {
    ...(lockedAt === undefined ? {} : { lockedAt }),
    ...(messageId === undefined ? {} : { messageId }),
    ...(turn === undefined ? {} : { turn }),
    ...(gardenBefore === undefined ? {} : { gardenBefore }),
  };
}

/** Whether the room still runs what was recorded; more days are fine. */
export function matchesRecord(record: OrderRecord, room: RoomOrder): boolean {
  if (record.order !== room.order || room.days < record.days) return false;
  if (MAKES_ITEMS.has(room.order))
    return (
      record.craftItem === room.craftItem && record.quantity === room.quantity
    );
  if (room.order === "build") return record.buildingSize === room.buildingSize;
  if (room.order === "enlarge") return record.size === room.size;
  if (room.order === "trade") return sameTrade(record.trade, room.trade);
  return true;
}

/** Far above any real record; more is a forged flag. */
export const MAX_RECORDS = 64;
const MAX_DAYS = 3650;
const MAX_GOLD = 10_000_000;
const MAX_QUANTITY = 10_000;
const MAX_CREATURES = 20;
const ID = /^[A-Za-z0-9]{1,64}$/;
const ORDER = /^[a-z]{1,20}$/;
const SIZE = /^[a-z]{1,20}$/;
const FACILITY_SIZE = /^[a-z]{0,20}$/;
const UUID = /^(Compendium|Item|Actor)\.[A-Za-z0-9._-]{1,200}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const wholeIn = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

const nullOr = (value: unknown, test: (v: unknown) => boolean): boolean =>
  value === null || test(value);

const isUuid = (v: unknown): v is string =>
  typeof v === "string" && UUID.test(v);
const isSize = (v: unknown): v is string =>
  typeof v === "string" && SIZE.test(v);
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

function readTrade(raw: unknown): TradeState | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw)) return undefined;
  const { operation, value, creatures, stocked } = raw;
  if (operation !== "buy" && operation !== "sell" && operation !== null)
    return undefined;
  if (value !== null && !wholeIn(value, 0, MAX_GOLD)) return undefined;
  if (typeof stocked !== "boolean" || !Array.isArray(creatures))
    return undefined;
  const list: unknown[] = creatures;
  if (list.length > MAX_CREATURES || !list.every(isUuid)) return undefined;
  return { operation, value, creatures: list, stocked };
}

function readRecruit(raw: unknown): RecruitChoice | null | undefined {
  return raw === null ? null : readRecruitChoice(raw);
}

/** Records made before trainers were kept have none. */
function readRecordTrainer(raw: unknown): Trainer | null | undefined {
  return raw === null || raw === undefined ? null : readTrainer(raw);
}

/** Records made before beneficiaries were kept have none. */
function readRecordBeneficiary(raw: unknown): string | null | undefined {
  return raw === null || raw === undefined ? null : readBeneficiary(raw);
}

/** Records made before notes existed have none. */
function readRecordNote(raw: unknown): ResearchNote | null | undefined {
  return raw === null || raw === undefined ? null : readNote(raw);
}

function scalarsOk(raw: Raw): boolean {
  return (
    nullOr(raw.entryId, isId) &&
    typeof raw.order === "string" &&
    ORDER.test(raw.order) &&
    nullOr(raw.craftItem, isUuid) &&
    wholeIn(raw.quantity, 1, MAX_QUANTITY) &&
    nullOr(raw.buildingSize, isSize) &&
    typeof raw.size === "string" &&
    FACILITY_SIZE.test(raw.size) &&
    wholeIn(raw.days, 0, MAX_DAYS) &&
    wholeIn(raw.costGp, 0, MAX_GOLD) &&
    typeof raw.issuedAt === "number" &&
    Number.isFinite(raw.issuedAt) &&
    isId(raw.by)
  );
}

const MAX_TURN = 1_000_000;

/** Fields records gained since `order-changes`; null or absent is none. */
function readLater(raw: Raw): Later | undefined {
  const none = (v: unknown): v is null | undefined =>
    v === undefined || v === null;
  const types = (v: unknown): v is string[] =>
    Array.isArray(v) && v.length <= 2 && v.every(isGardenType);
  const { lockedAt, messageId, turn, gardenBefore } = raw;
  if (!none(lockedAt) && !Number.isFinite(lockedAt)) return undefined;
  if (!none(messageId) && !isId(messageId)) return undefined;
  if (!none(turn) && !wholeIn(turn, 0, MAX_TURN)) return undefined;
  if (!none(gardenBefore) && !types(gardenBefore)) return undefined;
  return {
    ...(typeof lockedAt === "number" ? { lockedAt } : {}),
    ...(isId(messageId) ? { messageId } : {}),
    ...(typeof turn === "number" ? { turn } : {}),
    ...(types(gardenBefore) ? { gardenBefore } : {}),
  };
}

export function readOrderRecord(raw: unknown): OrderRecord | undefined {
  if (!isRecord(raw) || !scalarsOk(raw)) return undefined;
  const later = readLater(raw);
  if (!later) return undefined;
  const trade = readTrade(raw.trade);
  const recruit = readRecruit(raw.recruit);
  const note = readRecordNote(raw.note);
  const trainer = readRecordTrainer(raw.trainer);
  const beneficiary = readRecordBeneficiary(raw.beneficiary);
  if (
    trade === undefined ||
    recruit === undefined ||
    note === undefined ||
    trainer === undefined ||
    beneficiary === undefined
  )
    return undefined;
  return {
    entryId: raw.entryId as string | null,
    order: raw.order as string,
    craftItem: raw.craftItem as string | null,
    quantity: raw.quantity as number,
    buildingSize: raw.buildingSize as string | null,
    size: raw.size as string,
    trade,
    days: raw.days as number,
    costGp: raw.costGp as number,
    recruit,
    note,
    trainer,
    beneficiary,
    issuedAt: raw.issuedAt as number,
    by: raw.by as string,
    ...later,
  };
}

/** The bastion's order records by facility id; broken ones are dropped. */
export function readOrderRecords(
  raw: unknown,
): Readonly<Record<string, OrderRecord>> {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw)
    .filter(([id]) => ID.test(id))
    .slice(0, MAX_RECORDS)
    .flatMap(([id, value]) => {
      const record = readOrderRecord(value);
      return record ? [[id, record] as const] : [];
    });
  return Object.fromEntries(entries);
}
