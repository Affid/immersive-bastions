/**
 * The roster (docs/PLAN.md, 8.4): who is in which room, and how hirelings
 * move between the rooms of one bastion without going over a room's slots.
 * Lieutenants stay in the War Room, and nobody else moves into it.
 */
import { WAR_ROOM } from "./war-room.ts";

export interface RoomSlots {
  readonly id: string;
  readonly name: string;
  readonly subtype: string;
  readonly hirelings: readonly string[];
  readonly hirelingMax: number;
  readonly defenders: readonly string[];
  readonly defenderMax: number;
}

/** One entry in a room's hireling slots; the index tells duplicates apart. */
export interface SlotEntry {
  readonly roomId: string;
  readonly index: number;
  readonly uuid: string;
}

export type MoveTarget =
  | { readonly kind: "move"; readonly roomId: string }
  | {
      readonly kind: "swap";
      readonly roomId: string;
      readonly index: number;
      readonly uuid: string;
    };

export interface RoomChange {
  readonly roomId: string;
  readonly hirelings: readonly string[];
}

export type MoveRefusal = "gone" | "fixed" | "same" | "full";

export type MoveResult =
  | { readonly ok: true; readonly changes: readonly RoomChange[] }
  | { readonly ok: false; readonly reason: MoveRefusal };

/**
 * More entries than any room has slots: a forged list. Such a room takes
 * no part in moves, and the roster shows only its first entries.
 */
export const ROOM_LIMIT = 64;

/** Whether hirelings may move in or out: not the War Room's lieutenants. */
const movable = (room: RoomSlots): boolean =>
  room.subtype !== WAR_ROOM &&
  room.hirelingMax > 0 &&
  room.hirelings.length <= ROOM_LIMIT;

export function freeHirelingSlots(room: RoomSlots): number {
  if (!movable(room)) return 0;
  return Math.max(0, room.hirelingMax - room.hirelings.length);
}

const entryIn = (room: RoomSlots | undefined, entry: SlotEntry): boolean =>
  room?.hirelings[entry.index] === entry.uuid;

/** Where a hireling can go: rooms with space, then swaps with full ones. */
export function moveTargets(
  rooms: readonly RoomSlots[],
  from: SlotEntry,
): readonly MoveTarget[] {
  const source = rooms.find((r) => r.id === from.roomId);
  if (!source || !movable(source) || !entryIn(source, from)) return [];
  const others = rooms.filter((r) => r.id !== source.id && movable(r));
  const moves: MoveTarget[] = others
    .filter((r) => freeHirelingSlots(r) > 0)
    .map((r) => ({ kind: "move", roomId: r.id }));
  const swaps: MoveTarget[] = others
    .filter((r) => freeHirelingSlots(r) === 0)
    .flatMap((r) =>
      r.hirelings.map((uuid, index) => ({
        kind: "swap" as const,
        roomId: r.id,
        index,
        uuid,
      })),
    );
  return [...moves, ...swaps];
}

const replaced = (
  list: readonly string[],
  index: number,
  uuid: string,
): readonly string[] => list.map((u, i) => (i === index ? uuid : u));

function refusal(
  source: RoomSlots | undefined,
  target: RoomSlots | undefined,
  from: SlotEntry,
  to: MoveTarget,
): MoveRefusal | undefined {
  if (!source || !target || !entryIn(source, from)) return "gone";
  if (!movable(source) || !movable(target)) return "fixed";
  if (source.id === target.id) return "same";
  if (to.kind === "swap")
    return target.hirelings[to.index] === to.uuid ? undefined : "gone";
  return freeHirelingSlots(target) > 0 ? undefined : "full";
}

/**
 * The new hireling arrays for a move or swap, checked against the rooms as
 * they are now, so a stale window can't put a room over its slots.
 */
export function planMove(
  rooms: readonly RoomSlots[],
  from: SlotEntry,
  to: MoveTarget,
): MoveResult {
  const source = rooms.find((r) => r.id === from.roomId);
  const target = rooms.find((r) => r.id === to.roomId);
  const reason = refusal(source, target, from, to);
  if (reason || !source || !target)
    return { ok: false, reason: reason ?? "gone" };
  if (to.kind === "swap")
    return {
      ok: true,
      changes: [
        {
          roomId: source.id,
          hirelings: replaced(source.hirelings, from.index, to.uuid),
        },
        {
          roomId: target.id,
          hirelings: replaced(target.hirelings, to.index, from.uuid),
        },
      ],
    };
  return {
    ok: true,
    changes: [
      {
        roomId: source.id,
        hirelings: source.hirelings.filter((_u, i) => i !== from.index),
      },
      { roomId: target.id, hirelings: [...target.hirelings, from.uuid] },
    ],
  };
}

/** The list without the entry at `index`, if that entry is still `uuid`. */
export function withoutEntry(
  list: readonly string[],
  index: number,
  uuid: string,
): readonly string[] | undefined {
  if (list[index] !== uuid) return undefined;
  return list.filter((_u, i) => i !== index);
}

/** Staff found in no room's hireling or defender slots. */
export function unassigned(
  staff: readonly string[],
  rooms: readonly RoomSlots[],
): readonly string[] {
  const placed = new Set(
    rooms.flatMap((r) => [...r.hirelings, ...r.defenders]),
  );
  return staff.filter((uuid) => !placed.has(uuid));
}
