/**
 * The check before each advance (docs/PLAN.md 8.2): a running order must
 * be one the GM's client recorded. One it never recorded, or one changed
 * since, is held (no progress) until a GM accepts or resets it.
 */
import { matchesRecord, type OrderRecord } from "./order-record.ts";
import { isRunning, type RoomOrder } from "./room-order.ts";

/**
 * "failed": the room's check itself failed, so the GM decides.
 * "unlisted": a craft no tool list knows (M6 part 4); a GM's Accept lets
 * it run and remembers the item.
 */
export type HoldReason =
  "unrecorded" | "changed" | "caps" | "unlisted" | "failed";

/** A held room, as kept on the bastion actor. */
export interface OrderHold {
  readonly reason: HoldReason;
  /** The rules' price when the hold was made. */
  readonly costGp: number;
  /** World time. */
  readonly at: number;
  /** The craft item the room held for (an `unlisted` hold, M6 part 4). */
  readonly craftItem?: string;
}

export interface AuditInput {
  readonly room: RoomOrder;
  readonly record: OrderRecord | undefined;
  readonly held: boolean;
  /** The rules' price of what the room runs; null when they have none. */
  readonly costGp: number | null;
  readonly capsRefused: boolean;
  /** A craft no tool list knows, which the GM hasn't remembered. */
  readonly unlisted: boolean;
}

export type AuditVerdict =
  | { readonly kind: "idle" }
  | { readonly kind: "held" }
  | { readonly kind: "ok" }
  /** Free and allowed: record it, so later changes are seen. */
  | { readonly kind: "record" }
  | { readonly kind: "hold"; readonly reason: HoldReason };

export function auditRoom(input: AuditInput): AuditVerdict {
  const { room, record } = input;
  if (!isRunning(room)) return { kind: "idle" };
  if (input.held) return { kind: "held" };
  if (record && matchesRecord(record, room)) return { kind: "ok" };
  if (input.capsRefused) return { kind: "hold", reason: "caps" };
  if (input.unlisted) return { kind: "hold", reason: "unlisted" };
  if (input.costGp === 0) return { kind: "record" };
  return { kind: "hold", reason: record ? "changed" : "unrecorded" };
}

const REASONS: ReadonlySet<unknown> = new Set([
  "unrecorded",
  "changed",
  "caps",
  "unlisted",
  "failed",
]);
const MAX_GOLD = 10_000_000;
const UUID = /^[A-Za-z0-9_.-]{1,200}$/;

export function readHold(raw: unknown): OrderHold | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { reason, costGp, at, craftItem } = raw as Record<string, unknown>;
  if (!REASONS.has(reason)) return undefined;
  if (!Number.isSafeInteger(costGp)) return undefined;
  if ((costGp as number) < 0 || (costGp as number) > MAX_GOLD) return undefined;
  if (typeof at !== "number" || !Number.isFinite(at)) return undefined;
  const hold = { reason: reason as HoldReason, costGp: costGp as number, at };
  if (craftItem === undefined) return hold;
  return typeof craftItem === "string" && UUID.test(craftItem)
    ? { ...hold, craftItem }
    : undefined;
}
