/**
 * Whether a facility may take a new order. The checks run in
 * `dnd5e.preUseActivity`, so they cover every sheet that issues orders.
 */
export interface FacilityGate {
  /** An issued order waits for its cost to be paid. */
  readonly awaitingPayment: boolean;
  /** Finished results wait for their cost to be paid or forfeited. */
  readonly lockedBatch: boolean;
}

export type VetoReason = "awaiting-payment" | "locked-results";

export const OPEN_GATE: FacilityGate = Object.freeze({
  awaitingPayment: false,
  lockedBatch: false,
});

export function orderVeto(gate: FacilityGate): VetoReason | undefined {
  if (gate.awaitingPayment) return "awaiting-payment";
  if (gate.lockedBatch) return "locked-results";
  return undefined;
}
