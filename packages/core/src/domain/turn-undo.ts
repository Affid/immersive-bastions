/**
 * The undo record of a bastion turn (docs/PLAN-REVERT.md 3.2): what the
 * turn changed, made and deleted, read from snapshots taken before and
 * after it. Only the GM's client writes it; it is still read with
 * limits, and a field may only name a path the undo is allowed to write.
 */

/** A value as stored in a flag: JSON only. */
export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json };

export type DocKind =
  | "bastion"
  | "character"
  | "gm"
  | "facility"
  | "staff"
  | "item"
  | "effect"
  | "page";

/** One changed field; a side left out means the field wasn't there. */
export interface FieldChange {
  readonly doc: string;
  readonly path: string;
  readonly before?: Json;
  readonly after?: Json;
}

export interface Coins {
  readonly pp: number;
  readonly gp: number;
  readonly ep: number;
  readonly sp: number;
  readonly cp: number;
}

/** A purse or a character's coins, before and after the turn. */
export interface CoinChange {
  readonly doc: "bastion" | "character";
  readonly before: Coins;
  readonly after: Coins;
}

/** A document the turn made, with what it looked like after it. */
export interface MadeDoc {
  readonly doc: string;
  readonly look: Json;
}

/** A document the turn deleted, whole, so it can be made again. */
export interface DeletedDoc {
  readonly doc: string;
  readonly data: Json;
}

export interface UndoRecord {
  /** The GM's turn count after the turn. */
  readonly turn: number;
  readonly fields: readonly FieldChange[];
  readonly coins: readonly CoinChange[];
  readonly made: readonly MadeDoc[];
  readonly deleted: readonly DeletedDoc[];
  /** dnd5e's turn cards whose results were still left to claim. */
  readonly cards: readonly string[];
}

export const MAX_UNDO_CHARS = 64_000;
export const MAX_FIELDS = 400;
export const MAX_MADE = 100;
export const MAX_DELETED = 10;
export const MAX_CARDS = 5;
const MAX_PATH = 200;
const MAX_DEPTH = 8;

export const COIN_KEYS: readonly (keyof Coins)[] = [
  "pp",
  "gp",
  "ep",
  "sp",
  "cp",
];

const ID = "[A-Za-z0-9]{1,64}";
const DOC_KEYS: readonly [DocKind, RegExp][] = [
  ["bastion", /^bastion$/],
  ["character", /^character$/],
  ["gm", /^gm$/],
  ["facility", new RegExp(`^facility:${ID}$`)],
  ["staff", new RegExp(`^staff:${ID}$`)],
  ["item", new RegExp(`^item:(bastion|character):${ID}$`)],
  ["effect", new RegExp(`^effect:${ID}$`)],
  ["page", new RegExp(`^page:${ID}\\.${ID}$`)],
];

/** The kind of document a key names; undefined for anything else. */
export function docKind(key: string): DocKind | undefined {
  return DOC_KEYS.find(([, pattern]) => pattern.test(key))?.[0];
}

const FLAGS = "flags.immersive-bastions";
const FACILITY_FIELDS = [
  "system.progress",
  "system.craft",
  "system.trade",
  "system.building",
  "system.size",
  "system.disabled",
  "system.hirelings",
  "system.defenders",
  FLAGS,
];
const GM_KEYS = [
  "turn",
  "rolledFor",
  "outOfCommission",
  "walled",
  "idleTurns",
  "abandoned",
];

/** Where each kind of document may be written back (3.2). */
const PREFIXES: Readonly<Partial<Record<DocKind, readonly string[]>>> = {
  bastion: [FLAGS],
  facility: FACILITY_FIELDS,
  staff: [FLAGS],
  item: ["system.quantity"],
};

const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

/** Keys an object path must never pass through. */
const UNSAFE: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/** The bastion's own anchors, never written back by an undo. */
const ANCHORS = [`${FLAGS}.ownerUuid`, `${FLAGS}.schemaVersion`];

const under = (path: string, prefix: string): boolean =>
  path === prefix || path.startsWith(`${prefix}.`);

/** Whether the undo may write `path` on a document of this kind. */
export function pathAllowed(kind: DocKind, path: string): boolean {
  if (path.length > MAX_PATH) return false;
  const segments = path.split(".");
  const safe = (s: string) =>
    SEGMENT.test(s) && !s.startsWith("-") && !UNSAFE.has(s);
  if (!segments.every(safe)) return false;
  if (kind === "gm") return GM_KEYS.includes(path);
  if (under(path, `${FLAGS}.turnLog`)) return false;
  if (kind === "bastion" && ANCHORS.some((a) => under(path, a))) return false;
  const prefixes = PREFIXES[kind] ?? [];
  return prefixes.some((prefix) => under(path, prefix));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Plain JSON data, at most a few levels deep. */
export function isJson(value: unknown, depth = 0): value is Json {
  if (depth > MAX_DEPTH) return false;
  if (value === null || typeof value === "string") return true;
  if (typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => isJson(v, depth + 1));
  if (!isRecord(value)) return false;
  return Object.values(value).every((v) => isJson(v, depth + 1));
}

const FIELD_DOCS: ReadonlySet<DocKind> = new Set([
  "bastion",
  "gm",
  "facility",
  "staff",
  "item",
]);
const MADE_DOCS: ReadonlySet<DocKind> = new Set([
  "item",
  "effect",
  "staff",
  "page",
]);
const DELETED_DOCS: ReadonlySet<DocKind> = new Set(["effect"]);

function readField(v: unknown): FieldChange | undefined {
  if (!isRecord(v) || typeof v.doc !== "string" || typeof v.path !== "string")
    return undefined;
  const kind = docKind(v.doc);
  if (!kind || !FIELD_DOCS.has(kind) || !pathAllowed(kind, v.path))
    return undefined;
  const hasBefore = "before" in v && isJson(v.before);
  const hasAfter = "after" in v && isJson(v.after);
  if (!hasBefore && !hasAfter) return undefined;
  if (("before" in v && !hasBefore) || ("after" in v && !hasAfter))
    return undefined;
  return Object.freeze({
    doc: v.doc,
    path: v.path,
    ...(hasBefore ? { before: v.before as Json } : {}),
    ...(hasAfter ? { after: v.after as Json } : {}),
  });
}

function readCoins(v: unknown): Coins | undefined {
  if (!isRecord(v)) return undefined;
  const ok = COIN_KEYS.every((k) => {
    const n = v[k];
    return Number.isSafeInteger(n) && (n as number) >= 0;
  });
  if (!ok) return undefined;
  return Object.freeze(
    Object.fromEntries(COIN_KEYS.map((k) => [k, v[k] as number])),
  ) as unknown as Coins;
}

function readCoinChange(v: unknown): CoinChange | undefined {
  if (!isRecord(v) || (v.doc !== "bastion" && v.doc !== "character"))
    return undefined;
  const before = readCoins(v.before);
  const after = readCoins(v.after);
  return before && after
    ? Object.freeze({ doc: v.doc, before, after })
    : undefined;
}

function readDoc(
  v: unknown,
  kinds: ReadonlySet<DocKind>,
  key: "look" | "data",
): { readonly doc: string; readonly value: Json } | undefined {
  if (!isRecord(v) || typeof v.doc !== "string") return undefined;
  const kind = docKind(v.doc);
  if (!kind || !kinds.has(kind) || !isJson(v[key])) return undefined;
  return { doc: v.doc, value: v[key] };
}

/** Every item read, or undefined when one is unreadable or too many. */
function readAll<T>(
  raw: unknown,
  max: number,
  read: (v: unknown) => T | undefined,
): readonly T[] | undefined {
  if (!Array.isArray(raw) || raw.length > max) return undefined;
  const items = raw.map(read);
  return items.every((i) => i !== undefined)
    ? Object.freeze(items as T[])
    : undefined;
}

const isCardId = (v: unknown): string | undefined =>
  typeof v === "string" && new RegExp(`^${ID}$`).test(v) ? v : undefined;

/** The record as stored, or undefined when any part of it is unreadable. */
export function readUndo(raw: unknown): UndoRecord | undefined {
  if (!isRecord(raw) || !Number.isSafeInteger(raw.turn)) return undefined;
  if ((raw.turn as number) < 0) return undefined;
  const fields = readAll(raw.fields, MAX_FIELDS, readField);
  const coins = readAll(raw.coins, 2, readCoinChange);
  const made = readAll(raw.made, MAX_MADE, (v) => {
    const d = readDoc(v, MADE_DOCS, "look");
    return d ? Object.freeze({ doc: d.doc, look: d.value }) : undefined;
  });
  const deleted = readAll(raw.deleted, MAX_DELETED, (v) => {
    const d = readDoc(v, DELETED_DOCS, "data");
    return d ? Object.freeze({ doc: d.doc, data: d.value }) : undefined;
  });
  const cards = readAll(raw.cards, MAX_CARDS, isCardId);
  if (!fields || !coins || !made || !deleted || !cards) return undefined;
  const record = Object.freeze({
    turn: raw.turn as number,
    fields,
    coins,
    made,
    deleted,
    cards,
  });
  return undoFits(record) ? record : undefined;
}

/** Whether a record is small enough to keep. */
export function undoFits(record: UndoRecord): boolean {
  return (
    record.fields.length <= MAX_FIELDS &&
    record.made.length <= MAX_MADE &&
    record.deleted.length <= MAX_DELETED &&
    JSON.stringify(record).length <= MAX_UNDO_CHARS
  );
}
