/**
 * What a room on the map shows for its facility: whether it works, waits
 * for money, holds locked results or is out of use, and how far along
 * its order is (docs/PLAN.md, 8.8).
 */
export type RoomStatus =
  "unbuilt" | "disabled" | "locked" | "awaiting" | "working" | "idle";

export interface RoomInput {
  readonly built: boolean;
  readonly disabled: boolean;
  readonly awaitingPayment: boolean;
  readonly lockedResults: boolean;
  readonly progress: {
    readonly value: number;
    readonly max: number | null;
    readonly order: string;
  };
}

export interface RoomState {
  readonly status: RoomStatus;
  /** The running order, empty when none. */
  readonly order: string;
  /** From 0 to 1; 0 without an order. */
  readonly fraction: number;
  /** Days of work left; 0 without an order. */
  readonly daysLeft: number;
}

function statusOf(input: RoomInput, running: boolean): RoomStatus {
  if (!input.built) return "unbuilt";
  if (input.disabled) return "disabled";
  if (input.lockedResults) return "locked";
  if (input.awaitingPayment) return "awaiting";
  return running ? "working" : "idle";
}

export function roomState(input: RoomInput): RoomState {
  const { value, max, order } = input.progress;
  const running = max !== null && max > 0 && order !== "";
  const total = running ? max : 0;
  const done = Math.min(Math.max(value, 0), total);
  return {
    status: statusOf(input, running),
    order: running ? order : "",
    fraction: total > 0 ? done / total : 0,
    daysLeft: total - done,
  };
}
