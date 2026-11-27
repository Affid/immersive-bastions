/**
 * The module's own count of bastion turns, and what counts as one.
 * Several paths advance bastions (the GM's button, a group rest, the
 * calendar, Calendaria, Tidy); only some are a turn, and some arrive
 * twice for the same turn.
 */
export interface TurnState {
  readonly index: number;
  /** World time of the last turn, in seconds; null before the first. */
  readonly lastTurnAt: number | null;
}

export const START_TURN: TurnState = Object.freeze({
  index: 0,
  lastTurnAt: null,
});

export function nextTurn(state: TurnState, worldTime: number): TurnState {
  return Object.freeze({ index: state.index + 1, lastTurnAt: worldTime });
}

export interface AdvanceCall {
  readonly turn?: boolean;
  readonly duration?: number;
}

/**
 * Whether an advance is a bastion turn: not one marked `turn: false`
 * (the calendar's daily progress), and not a short step such as a
 * calendar module's single day. Duration 0 is dnd5e's turn button in
 * calendar mode; no duration means dnd5e's own default, a full turn.
 */
export function isTurnBoundary(call: AdvanceCall, turnDays: number): boolean {
  if (call.turn === false) return false;
  const { duration } = call;
  return duration === undefined || duration === 0 || duration >= turnDays;
}

/**
 * The days an advance moves bastions along: what the call says, else what
 * dnd5e uses then (none with its calendar on, a turn without it).
 */
export function advanceDays(
  call: AdvanceCall,
  turnDays: number,
  calendar: boolean,
): number {
  const days = call.duration ?? (calendar ? 0 : turnDays);
  return Number.isFinite(days) && days > 0 ? Math.floor(days) : 0;
}

export interface LastBoundary {
  readonly worldTime: number;
  /** Real time in milliseconds. */
  readonly at: number;
}

/** Repeats arrive at the same world time within moments (two modules). */
export const REPEAT_WINDOW_MS = 2000;

export function isRepeat(
  last: LastBoundary | undefined,
  worldTime: number,
  at: number,
): boolean {
  if (last?.worldTime !== worldTime) return false;
  return at - last.at < REPEAT_WINDOW_MS;
}
