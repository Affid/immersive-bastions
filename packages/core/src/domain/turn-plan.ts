import { deepEqual, type ItemLook, type Snapshot } from "./turn-diff.ts";
import {
  COIN_KEYS,
  type Coins,
  type CoinChange,
  type DeletedDoc,
  type FieldChange,
  type Json,
  type MadeDoc,
  type UndoRecord,
} from "./turn-undo.ts";

/**
 * Whether a turn's undo record still fits the world, and what undoing it
 * writes (docs/PLAN-REVERT.md 3.3, 3.12). All or nothing: any blocker
 * means nothing is written. A field matches when it still holds its value
 * after the turn (put back) or already its value before (left alone).
 */

export interface Blocker {
  readonly kind: "changed" | "gone" | "coins" | "claimed";
  readonly doc: string;
  readonly path?: string;
}

/** A field to write back; no value means the field is removed. */
export interface FieldWrite {
  readonly doc: string;
  readonly path: string;
  readonly value?: Json;
}

export interface UndoPlan {
  readonly blockers: readonly Blocker[];
  readonly fields: readonly FieldWrite[];
  readonly coins: readonly {
    readonly doc: CoinChange["doc"];
    readonly value: Coins;
  }[];
  /** Documents the turn made, to delete. */
  readonly remove: readonly string[];
  /** Documents the turn deleted, to make again. */
  readonly restore: readonly DeletedDoc[];
  /** dnd5e's turn cards whose results to mark claimed. */
  readonly cards: readonly string[];
}

const MISSING = Symbol("missing");

const isRec = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const itemView = (look: ItemLook | undefined): Json | typeof MISSING =>
  look ? { system: { quantity: look.quantity } } : MISSING;

/** The document a key names, shaped as its data, or MISSING. */
function viewOf(now: Snapshot, doc: string): unknown {
  const [kind, a, b] = doc.split(":");
  if (kind === "bastion") return { flags: { "immersive-bastions": now.flags } };
  if (kind === "gm") return now.gm;
  if (kind === "facility") return now.facilities[a ?? ""]?.data ?? MISSING;
  if (kind === "staff") {
    const look = now.staff[a ?? ""];
    return look ? { flags: { "immersive-bastions": look.flags } } : MISSING;
  }
  if (kind === "item")
    return itemView(
      a === "bastion" ? now.bastionItems[b ?? ""] : now.characterItems[b ?? ""],
    );
  return MISSING;
}

function valueAt(root: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((v, k) => (isRec(v) ? v[k] : undefined), root);
}

type FieldResult = { write: FieldWrite } | { blocker: Blocker } | "same";

function checkField(change: FieldChange, now: Snapshot): FieldResult {
  const root = viewOf(now, change.doc);
  if (root === MISSING) return { blocker: { kind: "gone", doc: change.doc } };
  const current = valueAt(root, change.path);
  if (deepEqual(current, change.after)) {
    const value = change.before;
    return {
      write: {
        doc: change.doc,
        path: change.path,
        ...(value === undefined ? {} : { value }),
      },
    };
  }
  if (deepEqual(current, change.before)) return "same";
  return { blocker: { kind: "changed", doc: change.doc, path: change.path } };
}

/** The look of a document now, as its made look records it. */
function lookNow(now: Snapshot, doc: string): unknown {
  const [kind, a, b] = doc.split(":");
  const id = a ?? "";
  if (kind === "item") {
    const l =
      a === "bastion" ? now.bastionItems[b ?? ""] : now.characterItems[b ?? ""];
    return l
      ? { name: l.name, quantity: l.quantity, container: l.container }
      : MISSING;
  }
  if (kind === "effect") {
    const l = now.effects[id];
    return l ? { name: l.name, flags: l.flags } : MISSING;
  }
  if (kind === "staff") return now.staff[id] ?? MISSING;
  if (kind === "page") return now.pages[id] ?? MISSING;
  return MISSING;
}

function checkMade(made: MadeDoc, now: Snapshot): Blocker | undefined {
  const current = lookNow(now, made.doc);
  if (current === MISSING) return { kind: "gone", doc: made.doc };
  // A staff actor's name is its owner's to change (PLAN.md 7.4).
  const same = made.doc.startsWith("staff:")
    ? deepEqual(
        (current as { flags: unknown }).flags,
        (made.look as { flags?: Json }).flags,
      )
    : deepEqual(current, made.look);
  return same ? undefined : { kind: "changed", doc: made.doc };
}

function coinsBack(change: CoinChange, now: Snapshot): Coins | undefined {
  const current = change.doc === "bastion" ? now.purse : now.coins;
  const back = Object.fromEntries(
    COIN_KEYS.map((k) => [k, current[k] + change.before[k] - change.after[k]]),
  ) as unknown as Coins;
  return COIN_KEYS.every((k) => back[k] >= 0) ? back : undefined;
}

function fieldParts(record: UndoRecord, now: Snapshot) {
  const results = record.fields.map((f) => checkField(f, now));
  return {
    writes: results.flatMap((r) =>
      typeof r === "object" && "write" in r ? [r.write] : [],
    ),
    blockers: results.flatMap((r) =>
      typeof r === "object" && "blocker" in r ? [r.blocker] : [],
    ),
  };
}

function coinParts(record: UndoRecord, now: Snapshot) {
  const back = record.coins.map((c) => ({
    doc: c.doc,
    value: coinsBack(c, now),
  }));
  return {
    writes: back.flatMap((c) =>
      c.value ? [{ doc: c.doc, value: c.value }] : [],
    ),
    blockers: back.flatMap((c): Blocker[] =>
      c.value ? [] : [{ kind: "coins", doc: c.doc }],
    ),
  };
}

function cardParts(record: UndoRecord, now: Snapshot) {
  const present = record.cards.filter((id) => now.cards[id] !== undefined);
  return {
    marks: present.filter((id) => now.cards[id]?.left === true),
    blockers: present
      .filter((id) => now.cards[id]?.left !== true)
      .map((id): Blocker => ({ kind: "claimed", doc: `card:${id}` })),
  };
}

/** What undoing the record writes now, or what blocks it. */
export function planUndo(record: UndoRecord, now: Snapshot): UndoPlan {
  const fields = fieldParts(record, now);
  const coins = coinParts(record, now);
  const made = record.made.map((m) => ({
    doc: m.doc,
    blocker: checkMade(m, now),
  }));
  const cards = cardParts(record, now);
  const blockers = [
    ...fields.blockers,
    ...coins.blockers,
    ...made.flatMap((m) => (m.blocker ? [m.blocker] : [])),
    ...cards.blockers,
  ];
  return {
    blockers,
    fields: fields.writes,
    coins: coins.writes,
    remove: made.filter((m) => !m.blocker).map((m) => m.doc),
    restore: record.deleted.filter((d) => lookNow(now, d.doc) === MISSING),
    cards: cards.marks,
  };
}
