/**
 * What the owner should do next with their bastion (docs/PLAN.md 8.9),
 * worked out from its state: payments first, then finished work held
 * until paid, events waiting for an answer, idle special facilities, and
 * the turn's choice between orders and Maintain. Shown at the top of the
 * Bastion window's Overview and, its first three, on dnd5e's Bastion tab.
 */
import type { Coins } from "./money.ts";
import type { RoomStatus } from "./room-state.ts";
import type { OrderRefusal, TurnMode } from "./turn-mode.ts";

export interface StepFacility {
  readonly id: string;
  readonly name: string;
  readonly special: boolean;
  readonly status: RoomStatus;
  /** The running or held order; empty without one. */
  readonly order: string;
  readonly daysLeft: number;
  /** How many orders it can be given now; refused ones aren't counted. */
  readonly orders: number;
  /** The open ledger entry it waits on, when there is one. */
  readonly owed?: {
    readonly entryId: string;
    readonly gp: number;
    readonly order: string;
  };
  /** Held until a GM accepts or resets its order. */
  readonly held?: boolean;
}

export interface StepsInput {
  readonly facilities: readonly StepFacility[];
  readonly mode: TurnMode;
  /** Events waiting for the owner's answer. */
  readonly choices: number;
  /** Why the owner can't give orders now, if they can't. */
  readonly refusal?: Exclude<OrderRefusal, "maintain">;
}

interface Owed {
  readonly facilityId: string;
  readonly name: string;
  readonly order: string;
  readonly gp: number;
  readonly entryId: string;
}

export type NextStep =
  | ({ readonly kind: "pay" } & Owed)
  | ({ readonly kind: "locked" } & Owed)
  | {
      readonly kind: "held";
      readonly facilityId: string;
      readonly name: string;
    }
  | { readonly kind: "answer"; readonly count: number }
  | {
      readonly kind: "idle";
      readonly facilityId: string;
      readonly name: string;
    }
  | { readonly kind: "choose" }
  | { readonly kind: "busy" }
  | { readonly kind: "maintained" }
  | {
      readonly kind: "absent";
      readonly reason: Exclude<OrderRefusal, "maintain">;
    };

/** A room waiting for money: what to pay, or held for the GM. */
function waitingStep(f: StepFacility): NextStep {
  if (f.held || !f.owed)
    return { kind: "held", facilityId: f.id, name: f.name };
  return {
    kind: f.status === "locked" ? "locked" : "pay",
    facilityId: f.id,
    name: f.name,
    order: f.owed.order,
    gp: f.owed.gp,
    entryId: f.owed.entryId,
  };
}

const isIdle = (f: StepFacility): boolean =>
  f.special && f.status === "idle" && f.orders > 0;

/** What the turn asks for once nothing waits on money or an answer. */
function turnSteps(input: StepsInput): readonly NextStep[] {
  if (input.refusal) return [{ kind: "absent", reason: input.refusal }];
  if (input.mode === "maintain") return [{ kind: "maintained" }];
  const idle: NextStep[] = input.facilities
    .filter(isIdle)
    .map((f) => ({ kind: "idle", facilityId: f.id, name: f.name }));
  if (input.mode === "undecided") return [...idle, { kind: "choose" }];
  return idle.length > 0 ? idle : [{ kind: "busy" }];
}

export function nextSteps(input: StepsInput): readonly NextStep[] {
  const { facilities } = input;
  const waiting = [
    ...facilities.filter((f) => f.status === "awaiting"),
    ...facilities.filter((f) => f.status === "locked"),
  ].map(waitingStep);
  const answer: NextStep[] =
    input.choices > 0 ? [{ kind: "answer", count: input.choices }] : [];
  const before = [...waiting, ...answer];
  // "All facilities are working" only when nothing else waits.
  const turn = turnSteps(input).filter(
    (s) => s.kind !== "busy" || before.length === 0,
  );
  return [...before, ...turn];
}

export interface FacilityCounts {
  readonly working: number;
  /** Idle special facilities; a basic one has nothing to do. */
  readonly idle: number;
  readonly awaiting: number;
  readonly locked: number;
  readonly disabled: number;
  readonly unbuilt: number;
}

export function facilityCounts(
  facilities: readonly StepFacility[],
): FacilityCounts {
  const count = (test: (f: StepFacility) => boolean): number =>
    facilities.filter(test).length;
  return {
    working: count((f) => f.status === "working"),
    idle: count((f) => f.special && f.status === "idle"),
    awaiting: count((f) => f.status === "awaiting"),
    locked: count((f) => f.status === "locked"),
    disabled: count((f) => f.status === "disabled"),
    unbuilt: count((f) => f.status === "unbuilt"),
  };
}

export type FacilityKind = "basic" | "special";

export interface Slots {
  /** Facilities of the kind that count against the limit. */
  readonly value: number;
  /** How many the character's level allows. */
  readonly max: number;
  /** Slots still free. */
  readonly free: number;
}

/** The most the table allows at a level, as dnd5e reads it; 0 when unreadable. */
function allowed(table: unknown, level: number): number {
  if (typeof table !== "object" || table === null) return 0;
  const reached = Object.entries(table as Record<string, unknown>)
    .map(([at, count]) => [Number(at), count] as const)
    .filter(
      ([at, count]) =>
        Number.isFinite(at) && at <= level && typeof count === "number",
    )
    .sort(([a], [b]) => a - b);
  const last = reached.at(-1)?.[1];
  return typeof last === "number" && last > 0 ? Math.floor(last) : 0;
}

/**
 * Free facility slots, as dnd5e's Bastion tab counts them from
 * `CONFIG.DND5E.facilities.advancement`: `chosen` counts basic facilities
 * and the special ones that aren't free.
 */
export function freeSlots(
  advancement: { readonly basic?: unknown; readonly special?: unknown },
  level: number,
  chosen: Readonly<Record<FacilityKind, number>>,
): Readonly<Record<FacilityKind, Slots>> {
  const slots = (kind: FacilityKind): Slots => {
    const max = allowed(advancement[kind], level);
    const value = chosen[kind];
    return { value, max, free: Math.max(0, max - value) };
  };
  return { basic: slots("basic"), special: slots("special") };
}

/** A bastion as read from its documents, before its steps are worked out. */
export interface BastionState {
  readonly facilities: readonly StepFacility[];
  readonly mode: TurnMode;
  /** Events waiting for the owner's answer. */
  readonly choices: number;
  readonly refusal?: Exclude<OrderRefusal, "maintain">;
  /** The bastion turn under way, counted from 1. */
  readonly turn: number;
  readonly purse: Coins;
}

/** A bastion at a glance: its state, next steps and facilities by state. */
export interface BastionSummary extends BastionState {
  readonly steps: readonly NextStep[];
  readonly counts: FacilityCounts;
}

export function summarize(state: BastionState): BastionSummary {
  return {
    ...state,
    steps: nextSteps(state),
    counts: facilityCounts(state.facilities),
  };
}
