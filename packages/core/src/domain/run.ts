import { SECONDS_PER_DAY } from "./time.ts";
/**
 * Playing through several weeks at once (docs/PLAN.md 8.1):
 * who gives orders, how long a run may be, what the GM may choose when a
 * run stops, and the preview of which queued orders go out when.
 */
import type { Presence } from "./turn-mode.ts";
import { takeNext, type RoomPlan } from "./week-plan.ts";

/** The longest run (docs/PLAN.md 13, item 15): one fixed number, no calendar's year. */
export const MAX_WEEKS = 60;

/** One choice per owner for the whole run (docs/PLAN.md 13, item 13). */
export type Availability = "present" | "in-touch" | "away" | "out";

export const AVAILABILITIES: readonly Availability[] = [
  "present",
  "in-touch",
  "away",
  "out",
];

export function availabilityOf(presence: Presence): Availability {
  if (presence.outOfCommission) return "out";
  if (presence.away) return presence.canCommunicate ? "in-touch" : "away";
  return "present";
}

export function presenceFor(availability: Availability): Presence {
  return {
    away: availability === "in-touch" || availability === "away",
    canCommunicate: availability === "in-touch",
    outOfCommission: availability === "out",
  };
}

/** Owners at the bastion or in touch by magic give orders; the rest Maintain. */
export function givesOrders(availability: Availability): boolean {
  return availability === "present" || availability === "in-touch";
}

/** A number of weeks from a form: a whole number from 1 to MAX_WEEKS. */
export function readWeeks(value: unknown): number | undefined {
  const n =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_WEEKS
    ? (n as number)
    : undefined;
}

/**
 * Why a run stops to ask: nobody can pay, the GM decides each cost
 * (setting), or the order was refused.
 */
export type StopReason = "unaffordable" | "approval" | "refused";

export type StopChoice = "retry" | "await" | "skip" | "remove" | "stop";

export function choicesFor(reason: StopReason): readonly StopChoice[] {
  return reason === "refused"
    ? ["retry", "skip", "remove", "stop"]
    : ["retry", "await", "skip", "remove", "stop"];
}

/** Weeks an order keeps its room busy: days past its end are lost. */
export function weeksFor(days: number, turnDays: number): number {
  return Math.max(1, Math.ceil(days / turnDays));
}

export interface RoomPreviewInput {
  readonly name: string;
  /** Weeks before the room is free: 0 when free now, null when held unpaid. */
  readonly busyWeeks: number | null;
  readonly room: RoomPlan;
}

export interface OwnerPreviewInput {
  readonly availability: Availability;
  readonly rooms: readonly RoomPreviewInput[];
  /** What can pay: the purse, and the owner's coins unless away. */
  readonly moneyGp: number;
}

export interface PreviewOrder {
  readonly room: string;
  readonly label: string;
  /** The week it goes out, from 1. */
  readonly week: number;
  readonly costGp: number;
}

export interface OwnerPreview {
  readonly givesOrders: boolean;
  readonly orders: readonly PreviewOrder[];
  readonly totalGp: number;
  readonly moneyGp: number;
  readonly shortGp: number;
  /** Rooms held for payment, which take no orders until paid. */
  readonly held: readonly string[];
}

function previewRoom(
  input: RoomPreviewInput,
  weeks: number,
  turnDays: number,
): PreviewOrder[] {
  if (input.busyWeeks === null) return [];
  const orders: PreviewOrder[] = [];
  let plan = { room: input.room };
  let week = input.busyWeeks + 1;
  while (week <= weeks) {
    const next = takeNext(plan, "room");
    if (!next) break;
    const { entry } = next;
    orders.push({
      room: input.name,
      label: entry.label,
      week,
      costGp: entry.config.costs.gold,
    });
    plan = { room: next.plan.room ?? input.room };
    week += weeksFor(entry.config.costs.days, turnDays);
  }
  return orders;
}

/** Roughly which queued orders go out when, what they cost, and what can pay. */
export function previewOwner(
  input: OwnerPreviewInput,
  weeks: number,
  turnDays: number,
): OwnerPreview {
  const gives = givesOrders(input.availability);
  const orders = gives
    ? input.rooms
        .flatMap((r) => previewRoom(r, weeks, turnDays))
        .sort((a, b) => a.week - b.week)
    : [];
  const totalGp = orders.reduce((sum, o) => sum + o.costGp, 0);
  return {
    givesOrders: gives,
    orders,
    totalGp,
    moneyGp: input.moneyGp,
    shortGp: Math.max(0, totalGp - input.moneyGp),
    held: gives
      ? input.rooms.filter((r) => r.busyWeeks === null).map((r) => r.name)
      : [],
  };
}

/**
 * Whole turns a clock change made elsewhere skipped (docs/PLAN.md 13, item 17): each
 * can be played afterwards. Nothing for a change shorter than a turn or
 * backwards; never more than a run may play.
 */
export function missedWeeks(deltaSeconds: number, turnDays: number): number {
  const weeks = Math.floor(deltaSeconds / (turnDays * SECONDS_PER_DAY));
  return Math.min(MAX_WEEKS, Math.max(0, weeks));
}
