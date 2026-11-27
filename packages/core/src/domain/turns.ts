/**
 * The module's own count of bastion turns. Several paths advance a turn
 * (the GM's button, a group rest, Calendaria, Tidy), and not all record
 * it in dnd5e's `bastionTurns` setting; calls at the same world time are
 * the same turn.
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

export function recordTurn(
  state: TurnState,
  worldTime: number,
): { readonly state: TurnState; readonly isNew: boolean } {
  if (state.lastTurnAt === worldTime) return { state, isNew: false };
  return {
    state: Object.freeze({ index: state.index + 1, lastTurnAt: worldTime }),
    isNew: true,
  };
}
