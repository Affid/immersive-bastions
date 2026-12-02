import {
  COIN_KEYS,
  undoFits,
  type Coins,
  type CoinChange,
  type DeletedDoc,
  type FieldChange,
  type Json,
  type MadeDoc,
  type UndoRecord,
} from "./turn-undo.ts";

/**
 * Snapshots of a character's bastion around a bastion turn, and their
 * difference, the turn's undo record (docs/PLAN-REVERT.md 3.2). The
 * GM's chunk reads the documents into a snapshot; this file only
 * compares plain data.
 */

export interface ItemLook {
  readonly name: string;
  /** The item's type; containers the turn made are kept (3.11). */
  readonly type: string;
  readonly quantity: number;
  readonly container: string | null;
}

export interface StaffLook {
  readonly name: string;
  /** The module's flags on the actor. */
  readonly flags: Json;
}

export interface FacilityLook {
  readonly name: string;
  /** Its fields the undo covers, shaped as the item's own data. */
  readonly data: Json;
}

export interface EffectLook {
  readonly name: string;
  /** The module's flags on the effect. */
  readonly flags: Json;
  /** The whole effect, so it can be made again. */
  readonly data: Json;
}

export interface PageLook {
  readonly name: string;
  readonly text: string;
  /** Players can see it. */
  readonly shown: boolean;
}

export interface CardLook {
  /** Its results are still left to claim. */
  readonly left: boolean;
}

type Docs<T> = Readonly<Record<string, T>>;

export interface Snapshot {
  /** The bastion actor's module flags, without the turn log. */
  readonly flags: Json;
  readonly purse: Coins;
  /** The character's coins. */
  readonly coins: Coins;
  readonly bastionItems: Docs<ItemLook>;
  /** The character's items other than facilities. */
  readonly characterItems: Docs<ItemLook>;
  readonly facilities: Docs<FacilityLook>;
  /** The character's effects that carry the module's flags. */
  readonly effects: Docs<EffectLook>;
  readonly staff: Docs<StaffLook>;
  /** The GM's state for the bastion. */
  readonly gm: Json;
  /** The lore journal's pages, keyed "journal.page". */
  readonly pages: Docs<PageLook>;
  /** dnd5e's turn cards of the character. */
  readonly cards: Docs<CardLook>;
}

export const FLAGS_PATH = "flags.immersive-bastions";

const isPlain = (value: unknown): value is Readonly<Record<string, Json>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Plain data compared by value; a key holding undefined counts as absent. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)
      return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (!isPlain(a) || !isPlain(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((k) => deepEqual(a[k], b[k]));
}

const join = (path: string, key: string): string =>
  path === "" ? key : `${path}.${key}`;

/**
 * The fields that differ between two values of one document, as paths
 * under `path`: changed leaves, and parts added or removed whole at
 * their root. Arrays are whole values.
 */
export function diffValues(
  doc: string,
  was: Json | undefined,
  now: Json | undefined,
  path: string,
): FieldChange[] {
  if (deepEqual(was, now)) return [];
  if (isPlain(was) && isPlain(now)) {
    const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])];
    return keys.flatMap((k) => diffValues(doc, was[k], now[k], join(path, k)));
  }
  return [
    {
      doc,
      path,
      ...(was === undefined ? {} : { before: was }),
      ...(now === undefined ? {} : { after: now }),
    },
  ];
}

function coinChange(
  doc: CoinChange["doc"],
  was: Coins,
  now: Coins,
): CoinChange[] {
  const same = COIN_KEYS.every((k) => was[k] === now[k]);
  return same ? [] : [{ doc, before: was, after: now }];
}

/** Changes to documents there before and after, one prefix each. */
function sharedFields<T>(
  was: Docs<T>,
  now: Docs<T>,
  key: (id: string) => string,
  view: (look: T) => Json,
): FieldChange[] {
  return Object.keys(now)
    .filter((id) => was[id] !== undefined)
    .flatMap((id) =>
      diffValues(key(id), view(was[id] as T), view(now[id] as T), ""),
    );
}

const itemView = (look: ItemLook): Json => ({
  system: { quantity: look.quantity },
});
const staffView = (look: StaffLook): Json => ({
  flags: { "immersive-bastions": look.flags },
});

function fieldsOf(was: Snapshot, now: Snapshot): FieldChange[] {
  return [
    ...diffValues("bastion", was.flags, now.flags, FLAGS_PATH),
    ...sharedFields(
      was.facilities,
      now.facilities,
      (id) => `facility:${id}`,
      (l) => l.data,
    ),
    ...sharedFields(was.staff, now.staff, (id) => `staff:${id}`, staffView),
    ...sharedFields(
      was.bastionItems,
      now.bastionItems,
      (id) => `item:bastion:${id}`,
      itemView,
    ),
    ...sharedFields(
      was.characterItems,
      now.characterItems,
      (id) => `item:character:${id}`,
      itemView,
    ),
    ...diffValues("gm", was.gm, now.gm, ""),
  ];
}

const added = <T>(was: Docs<T>, now: Docs<T>): [string, T][] =>
  Object.entries(now).filter(([id]) => was[id] === undefined);

/** Items the turn made, without the storage containers it made. */
const addedItems = (was: Docs<ItemLook>, now: Docs<ItemLook>) =>
  added(was, now).filter(([, l]) => l.type !== "container");

const itemLook = (l: ItemLook): Json => ({
  name: l.name,
  quantity: l.quantity,
  container: l.container,
});

function madeOf(was: Snapshot, now: Snapshot): MadeDoc[] {
  return [
    ...addedItems(was.bastionItems, now.bastionItems).map(([id, l]) => ({
      doc: `item:bastion:${id}`,
      look: itemLook(l),
    })),
    ...addedItems(was.characterItems, now.characterItems).map(([id, l]) => ({
      doc: `item:character:${id}`,
      look: itemLook(l),
    })),
    ...added(was.effects, now.effects).map(([id, l]) => ({
      doc: `effect:${id}`,
      look: { name: l.name, flags: l.flags },
    })),
    ...added(was.staff, now.staff).map(([id, l]) => ({
      doc: `staff:${id}`,
      look: { name: l.name, flags: l.flags },
    })),
    ...added(was.pages, now.pages).map(([id, l]) => ({
      doc: `page:${id}`,
      look: { name: l.name, text: l.text, shown: l.shown },
    })),
  ];
}

/** Documents a turn never deletes that went during it (someone else). */
function lostDuringTurn(was: Snapshot, now: Snapshot): boolean {
  const gone = <T>(a: Docs<T>, b: Docs<T>): boolean =>
    Object.keys(a).some((id) => b[id] === undefined);
  return (
    gone(was.bastionItems, now.bastionItems) ||
    gone(was.characterItems, now.characterItems) ||
    gone(was.facilities, now.facilities) ||
    gone(was.staff, now.staff) ||
    gone(was.pages, now.pages)
  );
}

export type TurnDiff =
  { readonly record: UndoRecord } | { readonly noUndo: "big" | "mixed" };

/** The undo record of a turn, or why there can't be one. */
export function diffSnapshots(
  was: Snapshot,
  now: Snapshot,
  turn: number,
): TurnDiff {
  if (lostDuringTurn(was, now)) return { noUndo: "mixed" };
  const deleted: DeletedDoc[] = Object.entries(was.effects)
    .filter(([id]) => now.effects[id] === undefined)
    .map(([id, l]) => ({ doc: `effect:${id}`, data: l.data }));
  const record: UndoRecord = {
    turn,
    fields: fieldsOf(was, now),
    coins: [
      ...coinChange("bastion", was.purse, now.purse),
      ...coinChange("character", was.coins, now.coins),
    ],
    made: madeOf(was, now),
    deleted,
    cards: Object.entries(now.cards)
      .filter(([id, card]) => was.cards[id] === undefined && card.left)
      .map(([id]) => id),
  };
  return undoFits(record) ? { record } : { noUndo: "big" };
}
