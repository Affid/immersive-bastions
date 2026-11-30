/**
 * A bastion's week plan (docs/PLAN.md 8.1, and 13 item 12): per
 * room, one-off orders taken in the order given, and at most one
 * repeating order, taken whenever no one-off order is left. Used only by
 * "Play through weeks". Kept in a flag owners can write, so every read
 * is checked and what doesn't check out is dropped and counted.
 */
import {
  cleanOrderConfig,
  isQueueable,
  type OrderConfig,
} from "./order-config.ts";
import { readGardenChange, type GardenChange } from "./modes.ts";
import { readRecruitChoice, type RecruitChoice } from "./recruit.ts";
import { readNote, type ResearchNote } from "./research.ts";

export interface QueuedOrder {
  readonly id: string;
  /** The facility's order activity to replay. */
  readonly activityId: string;
  readonly order: string;
  /** dnd5e's usage config from the order dialog, checked. */
  readonly config: OrderConfig;
  /** What the owner sees, such as "Craft: Longsword". */
  readonly label: string;
  /** Research at a lore room: the note asked when it was queued (8.6). */
  readonly note?: ResearchNote;
  /** A Garden's Change: the new type asked when it was queued (M6 part 4). */
  readonly garden?: GardenChange;
  /** A Menagerie's creature or the War Room's troops, chosen when queued. */
  readonly recruit?: QueuedRecruit;
}

/** A recruit chosen when queued; a guild's assignment is the room's own. */
export type QueuedRecruit = Exclude<RecruitChoice, { readonly kind: "guild" }>;

function readQueuedRecruit(
  order: string,
  raw: unknown,
): QueuedRecruit | undefined {
  const choice = order === "recruit" ? readRecruitChoice(raw) : undefined;
  return choice?.kind === "guild" ? undefined : choice;
}

export interface RoomPlan {
  readonly queue: readonly QueuedOrder[];
  readonly repeat: QueuedOrder | null;
}

/** By facility id. */
export type WeekPlan = Readonly<Record<string, RoomPlan>>;

export const EMPTY_ROOM: RoomPlan = Object.freeze({ queue: [], repeat: null });

/** One-off orders a room may hold. */
export const MAX_QUEUE = 20;
/** Far more rooms than any bastion has; a bigger plan is a forged flag. */
export const MAX_ROOMS = 50;
export const MAX_LABEL = 120;
const ID = /^[A-Za-z0-9]{1,32}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readOrder(value: unknown): QueuedOrder | undefined {
  if (!isRecord(value)) return undefined;
  const { id, activityId, order, label } = value;
  const config = cleanOrderConfig(value.config);
  if (
    typeof id !== "string" ||
    !ID.test(id) ||
    typeof activityId !== "string" ||
    !ID.test(activityId) ||
    typeof order !== "string" ||
    !isQueueable(order) ||
    typeof label !== "string" ||
    label.length > MAX_LABEL ||
    !config
  )
    return undefined;
  const base = { id, activityId, order, config, label };
  if (value.recruit !== undefined) {
    const recruit = readQueuedRecruit(order, value.recruit);
    return recruit ? { ...base, recruit } : undefined;
  }
  if (value.garden !== undefined) {
    const garden = readGardenChange(value.garden);
    return garden ? { ...base, garden } : undefined;
  }
  if (value.note === undefined) return base;
  const note = readNote(value.note);
  return note ? { ...base, note } : undefined;
}

const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];

interface Read<T> {
  readonly value: T;
  readonly dropped: number;
}

/** A stored room: the repeat is a list of none or one (see `storedRoom`). */
function readRoom(value: Raw): Read<RoomPlan> {
  const queued = listOf(value.queue);
  const repeats = listOf(value.repeat);
  // Only a full queue's worth is read: the flag may be forged and huge.
  const kept = queued.slice(0, MAX_QUEUE).flatMap((o) => readOrder(o) ?? []);
  const repeat = repeats.length === 1 ? (readOrder(repeats[0]) ?? null) : null;
  return {
    value: { queue: kept, repeat },
    dropped: queued.length - kept.length + repeats.length - (repeat ? 1 : 0),
  };
}

const entriesIn = (value: unknown): number =>
  isRecord(value)
    ? listOf(value.queue).length + listOf(value.repeat).length
    : 1;

/** The plan in a flag; what can't be read is left out and counted. */
export function readWeekPlan(stored: unknown): {
  readonly plan: WeekPlan;
  readonly dropped: number;
} {
  if (!isRecord(stored)) return { plan: {}, dropped: 0 };
  let dropped = 0;
  const rooms: [string, RoomPlan][] = [];
  for (const [key, value] of Object.entries(stored)) {
    if (!ID.test(key) || !isRecord(value) || rooms.length >= MAX_ROOMS) {
      dropped += entriesIn(value);
      continue;
    }
    const room = readRoom(value);
    dropped += room.dropped;
    rooms.push([key, room.value]);
  }
  return { plan: Object.fromEntries(rooms), dropped };
}

/**
 * A room as stored. Foundry merges objects on update but replaces arrays,
 * so the repeat is kept as a list of none or one: a new repeat can never
 * keep fields of the old one.
 */
export function storedRoom(room: RoomPlan): {
  readonly queue: readonly QueuedOrder[];
  readonly repeat: readonly QueuedOrder[];
} {
  return { queue: room.queue, repeat: room.repeat ? [room.repeat] : [] };
}

export function roomOf(plan: WeekPlan, roomId: string): RoomPlan {
  return plan[roomId] ?? EMPTY_ROOM;
}

export function isFull(room: RoomPlan): boolean {
  return room.queue.length >= MAX_QUEUE;
}

const withRoom = (plan: WeekPlan, roomId: string, room: RoomPlan): WeekPlan =>
  Object.freeze({ ...plan, [roomId]: room });

/** Adds a one-off order at the end of the room's queue. */
export function addOrder(
  plan: WeekPlan,
  roomId: string,
  entry: QueuedOrder,
): WeekPlan {
  const room = roomOf(plan, roomId);
  if (isFull(room)) throw new RangeError(`Room "${roomId}" has a full queue`);
  return withRoom(plan, roomId, { ...room, queue: [...room.queue, entry] });
}

export function removeOrder(
  plan: WeekPlan,
  roomId: string,
  entryId: string,
): WeekPlan {
  const room = roomOf(plan, roomId);
  return withRoom(plan, roomId, {
    queue: room.queue.filter((o) => o.id !== entryId),
    repeat: room.repeat?.id === entryId ? null : room.repeat,
  });
}

/** Moves a one-off order one place up (-1) or down (1). */
export function moveOrder(
  plan: WeekPlan,
  roomId: string,
  entryId: string,
  delta: -1 | 1,
): WeekPlan {
  const room = roomOf(plan, roomId);
  const from = room.queue.findIndex((o) => o.id === entryId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= room.queue.length) return plan;
  const queue = room.queue.map((o, i) => {
    if (i === from) return room.queue[to] ?? o;
    if (i === to) return room.queue[from] ?? o;
    return o;
  });
  return withRoom(plan, roomId, { ...room, queue });
}

/**
 * Makes an order the room's repeat, or stops it repeating. An order
 * that stops repeating, or is replaced, goes to the end of the queue.
 */
export function setRepeat(
  plan: WeekPlan,
  roomId: string,
  entryId: string,
  repeat: boolean,
): WeekPlan {
  const room = roomOf(plan, roomId);
  if (!repeat) {
    if (room.repeat?.id !== entryId) return plan;
    return withRoom(plan, roomId, {
      queue: [...room.queue, room.repeat],
      repeat: null,
    });
  }
  const entry = room.queue.find((o) => o.id === entryId);
  if (!entry) return plan;
  const rest = room.queue.filter((o) => o.id !== entryId);
  return withRoom(plan, roomId, {
    queue: room.repeat ? [...rest, room.repeat] : rest,
    repeat: entry,
  });
}

/** The room's next order: a one-off, used up, or else the repeat, kept. */
export function takeNext(
  plan: WeekPlan,
  roomId: string,
): { readonly entry: QueuedOrder; readonly plan: WeekPlan } | undefined {
  const room = roomOf(plan, roomId);
  const [first, ...rest] = room.queue;
  if (first)
    return {
      entry: first,
      plan: withRoom(plan, roomId, { ...room, queue: rest }),
    };
  return room.repeat ? { entry: room.repeat, plan } : undefined;
}

export interface PlanCosts {
  readonly oneOffs: number;
  readonly oneOffGp: number;
  /** Repeating orders, and what one week of them costs. */
  readonly repeats: number;
  readonly repeatGp: number;
}

const gold = (orders: readonly QueuedOrder[]): number =>
  orders.reduce((sum, o) => sum + o.config.costs.gold, 0);

/** What the one-off orders cost in all, and what a week of repeats costs. */
export function planCosts(
  plan: WeekPlan,
  roomIds: readonly string[] = Object.keys(plan),
): PlanCosts {
  const rooms = roomIds.map((id) => roomOf(plan, id));
  const oneOffs = rooms.flatMap((r) => r.queue);
  const repeats = rooms.flatMap((r) => (r.repeat ? [r.repeat] : []));
  return {
    oneOffs: oneOffs.length,
    oneOffGp: gold(oneOffs),
    repeats: repeats.length,
    repeatGp: gold(repeats),
  };
}
