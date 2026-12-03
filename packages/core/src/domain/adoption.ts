/**
 * The adoption wizard's rules (docs/PLAN.md 8.10): what a bastion dnd5e
 * ran on its own still needs decided, the defaults the GM starts from,
 * and the request the wizard sends to the active GM's client.
 */
import { GARDEN_TYPES, isGardenType, type GardenType } from "./modes.ts";
import { checkHarvest, GARDEN } from "./room-crafts.ts";
import { creatureRoom } from "./menagerie.ts";
import { WAR_ROOM } from "./war-room.ts";

/** What becomes of a held room's running order. */
export const ORDER_CHOICES = [
  "paid",
  "owner",
  "free",
  "reset",
  "later",
] as const;
export type OrderChoice = (typeof ORDER_CHOICES)[number];

/** What becomes of an old unpaid card: let go, or a debt. */
export const CARD_CHOICES = ["letGo", "owes"] as const;
export type CardChoice = (typeof CARD_CHOICES)[number];

/** dnd5e's order card, as the wizard reads it. */
export interface OrderCard {
  readonly id: string;
  readonly facilityId: string;
  readonly order: string;
  readonly gold: number;
  readonly paid: boolean;
  /** Real time the card was made: the latest is the running order's. */
  readonly timestamp: number;
  /** The ledger already tracks it (the card's `ledgerId` flag). */
  readonly linked: boolean;
}

/** The room's latest card for the order it runs, unless already tracked. */
export function runningCard(
  cards: readonly OrderCard[],
  facilityId: string,
  order: string,
): OrderCard | undefined {
  const latest = cards
    .filter((c) => c.facilityId === facilityId && c.order === order)
    .reduce<OrderCard | undefined>(
      (best, c) => (!best || c.timestamp > best.timestamp ? c : best),
      undefined,
    );
  return latest && !latest.linked ? latest : undefined;
}

/** Paid already when dnd5e's card, or else the room, says so. */
export function orderDefault(
  roomPaid: boolean,
  card: OrderCard | undefined,
): OrderChoice {
  return (card ? paidCard(card) : roomPaid) ? "paid" : "owner";
}

/** The most gold a card counts for, as the books keep it. */
export const MAX_CARD_GOLD = 10_000_000;

/** dnd5e's card says gold was paid: a paid card of nothing says nothing. */
function paidCard(card: OrderCard | undefined): boolean {
  return card !== undefined && card.paid && card.gold > 0;
}

/** What Paid already writes in the books: what dnd5e's card says was paid. */
export function paidAmount(
  card: OrderCard | undefined,
  rulesGp: number,
): number {
  return card && paidCard(card) ? card.gold : rulesGp;
}

export const MAX_OLD_CARDS = 200;

/**
 * Unpaid cards with gold the ledger doesn't track, besides the running
 * orders' own: dnd5e dropped their cost when the order finished or was
 * replaced. Newest first, at most MAX_OLD_CARDS.
 */
export function oldUnpaidCards(
  cards: readonly OrderCard[],
  runningIds: ReadonlySet<string>,
): readonly OrderCard[] {
  return cards
    .filter((c) => c.gold > 0 && !c.paid && !c.linked && !runningIds.has(c.id))
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_OLD_CARDS);
}

export type AdoptRole = "hireling" | "defender" | "lieutenant" | "creature";
export type SlotKind = "hirelings" | "defenders";

/** The role an actor gets from where it was placed. */
export function roleFor(subtype: string, slot: SlotKind): AdoptRole {
  if (slot === "hirelings")
    return subtype === WAR_ROOM ? "lieutenant" : "hireling";
  return creatureRoom(subtype) ? "creature" : "defender";
}

/** One entry of a room's slots. */
export interface PlacedSlot {
  readonly facilityId: string;
  readonly subtype: string;
  readonly slot: SlotKind;
  readonly uuid: string;
}

/** An actor found in the slots, as the foundry side read it. */
export interface PlacedActor {
  readonly uuid: string;
  /** A world NPC the GM's client can flag. */
  readonly linkable: boolean;
  /** Already the module's staff of this character, linked or hired. */
  readonly own: boolean;
  /** Also placed in another character's rooms. */
  readonly elsewhere: boolean;
}

export interface StaffRow {
  readonly uuid: string;
  readonly role: AdoptRole;
  readonly rooms: readonly string[];
  readonly canLink: boolean;
}

/**
 * One row per hand-placed actor, its role from its first placement. The
 * module's staff and actors that no longer exist are left out.
 */
export function staffRows(
  slots: readonly PlacedSlot[],
  actors: ReadonlyMap<string, PlacedActor>,
): readonly StaffRow[] {
  const rows = new Map<string, StaffRow>();
  for (const s of slots) {
    const actor = actors.get(s.uuid);
    if (!actor || actor.own) continue;
    const row = rows.get(s.uuid);
    if (row) {
      if (!row.rooms.includes(s.facilityId))
        rows.set(s.uuid, { ...row, rooms: [...row.rooms, s.facilityId] });
      continue;
    }
    rows.set(s.uuid, {
      uuid: s.uuid,
      role: roleFor(s.subtype, s.slot),
      rooms: [s.facilityId],
      canLink: actor.linkable && !actor.elsewhere,
    });
  }
  return [...rows.values()];
}

/**
 * The defender to become the bastion's shared one: the linkable actor
 * repeated most in defender slots outside the Menagerie, twice at least.
 * None when the bastion already has one.
 */
export function sharedDefender(
  slots: readonly PlacedSlot[],
  rows: readonly StaffRow[],
  hasShared: boolean,
): string | undefined {
  if (hasShared) return undefined;
  const linkable = new Set(rows.filter((r) => r.canLink).map((r) => r.uuid));
  const counts = new Map<string, number>();
  for (const s of slots)
    if (
      s.slot === "defenders" &&
      creatureRoom(s.subtype) === undefined &&
      linkable.has(s.uuid)
    )
      counts.set(s.uuid, (counts.get(s.uuid) ?? 0) + 1);
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= 2 ? best[0] : undefined;
}

/** The Garden type whose harvest the item is, when one names it. */
export function guessGardenType(
  identifier: string | undefined,
): GardenType | undefined {
  if (!identifier) return undefined;
  return GARDEN_TYPES.find(
    (type) =>
      checkHarvest(identifier, { subtype: GARDEN, gardenTypes: [type] })
        .kind === "ok",
  );
}

/** What the wizard sends for one character; "later" and "leave" aren't sent. */
export interface AdoptionRequest {
  readonly characterUuid: string;
  /** Each with the order the GM saw, so a room that changed is skipped. */
  readonly orders: readonly {
    readonly facilityId: string;
    readonly order: string;
    readonly choice: Exclude<OrderChoice, "later">;
  }[];
  readonly cards: readonly {
    readonly messageId: string;
    readonly choice: CardChoice;
  }[];
  /** World actors to link as staff. */
  readonly link: readonly string[];
  readonly gardens: readonly {
    readonly facilityId: string;
    readonly types: readonly GardenType[];
  }[];
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const ORDER = /^[A-Za-z]{1,32}$/;
const ACTOR = /^Actor\.[A-Za-z0-9]{1,64}$/;
const LIMITS = { orders: 64, cards: MAX_OLD_CARDS, link: 128, gardens: 64 };
const SENT_ORDERS: ReadonlySet<unknown> = new Set(
  ORDER_CHOICES.filter((c) => c !== "later"),
);
const SENT_CARDS: ReadonlySet<unknown> = new Set(CARD_CHOICES);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** A list of at most `max` rows, each read by `read`; any bad row fails it. */
function readList<T>(
  raw: unknown,
  max: number,
  read: (row: unknown) => T | undefined,
): readonly T[] | undefined {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > max) return undefined;
  const rows = (raw as unknown[]).map(read);
  return rows.every((r): r is T => r !== undefined) ? rows : undefined;
}

const unique = (keys: readonly string[]): boolean =>
  new Set(keys).size === keys.length;

function readOrder(row: unknown) {
  if (!isRecord(row) || typeof row.facilityId !== "string") return undefined;
  if (!ID.test(row.facilityId) || !SENT_ORDERS.has(row.choice))
    return undefined;
  if (typeof row.order !== "string" || !ORDER.test(row.order)) return undefined;
  return {
    facilityId: row.facilityId,
    order: row.order,
    choice: row.choice as Exclude<OrderChoice, "later">,
  };
}

function readCard(row: unknown) {
  if (!isRecord(row) || typeof row.messageId !== "string") return undefined;
  if (!ID.test(row.messageId) || !SENT_CARDS.has(row.choice)) return undefined;
  return { messageId: row.messageId, choice: row.choice as CardChoice };
}

function readGarden(row: unknown) {
  if (!isRecord(row) || typeof row.facilityId !== "string") return undefined;
  const { types } = row;
  if (!ID.test(row.facilityId) || !Array.isArray(types)) return undefined;
  const kept = (types as unknown[]).filter(isGardenType);
  if (kept.length !== types.length || kept.length < 1 || kept.length > 2)
    return undefined;
  return { facilityId: row.facilityId, types: kept };
}

const readActor = (row: unknown): string | undefined =>
  typeof row === "string" && ACTOR.test(row) ? row : undefined;

/** The wizard's request, checked whole: a bad row refuses all of it. */
export function readAdoption(raw: unknown): AdoptionRequest | undefined {
  if (!isRecord(raw) || typeof raw.characterUuid !== "string") return undefined;
  if (!ACTOR.test(raw.characterUuid)) return undefined;
  const orders = readList(raw.orders, LIMITS.orders, readOrder);
  const cards = readList(raw.cards, LIMITS.cards, readCard);
  const link = readList(raw.link, LIMITS.link, readActor);
  const gardens = readList(raw.gardens, LIMITS.gardens, readGarden);
  if (!orders || !cards || !link || !gardens) return undefined;
  const distinct =
    unique(orders.map((o) => o.facilityId)) &&
    unique(cards.map((c) => c.messageId)) &&
    unique(link) &&
    unique(gardens.map((g) => g.facilityId));
  if (!distinct) return undefined;
  return { characterUuid: raw.characterUuid, orders, cards, link, gardens };
}
