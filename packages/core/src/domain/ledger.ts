import type { PurseDeduction } from "./money.ts";

/**
 * What a bastion owes and has paid. Entries are frozen and only change
 * through `transition`, which allows the moves in TRANSITIONS.
 */
export type LedgerStatus =
  | "awaiting"
  | "locked"
  | "paid"
  | "waived"
  | "forfeited"
  | "refunded"
  /** An event's cost the owner didn't take on (an opportunity, a bribe). */
  | "declined"
  /** An order cancelled before it was paid. */
  | "cancelled";

/** Where an entry comes from; "service" is a visitor's work, paid at once. */
export type LedgerSource = "order" | "upkeep" | "bribe" | "event" | "service";

/** Where a payment came from, in copper: the character, then the purse. */
export interface PaidFrom {
  readonly character: number;
  readonly purse: number;
}

export interface LedgerEntry {
  readonly id: string;
  readonly facilityId: string;
  readonly source: LedgerSource;
  /** The bastion order, for entries that come from one. */
  readonly order?: string;
  readonly amountGp: number;
  readonly status: LedgerStatus;
  /** World time, in seconds. */
  readonly createdAt: number;
  readonly resolvedAt?: number;
  readonly payerUuid?: string;
  /** Kept since `order-changes`; older payments refund into the purse. */
  readonly paidFrom?: PaidFrom;
}

/** An object keyed by entry id, as stored in a document's flags. */
export type Ledger = Readonly<Record<string, LedgerEntry>>;

const STARTING: readonly LedgerStatus[] = ["awaiting", "locked"];

const TRANSITIONS: Readonly<Record<LedgerStatus, readonly LedgerStatus[]>> = {
  awaiting: ["paid", "waived", "refunded", "declined", "cancelled"],
  locked: ["paid", "waived", "forfeited", "cancelled"],
  paid: ["refunded"],
  waived: [],
  forfeited: [],
  refunded: [],
  declined: [],
  cancelled: [],
};

const OPEN: readonly LedgerStatus[] = ["awaiting", "locked"];

export function createEntry(
  data: Omit<LedgerEntry, "resolvedAt" | "payerUuid">,
): LedgerEntry {
  if (!Number.isInteger(data.amountGp) || data.amountGp < 0)
    throw new RangeError(
      `A ledger amount must be whole gold, not ${String(data.amountGp)}`,
    );
  if (!STARTING.includes(data.status))
    throw new Error(`A ledger entry can't start as "${data.status}"`);
  return Object.freeze({ ...data });
}

export function transition(
  entry: LedgerEntry,
  to: LedgerStatus,
  at: number,
  payerUuid?: string,
): LedgerEntry {
  if (!TRANSITIONS[entry.status].includes(to))
    throw new Error(
      `A ledger entry can't go from "${entry.status}" to "${to}"`,
    );
  return Object.freeze({
    ...entry,
    status: to,
    resolvedAt: at,
    ...(payerUuid === undefined ? {} : { payerUuid }),
  });
}

/** The copper a payment plan took from the character and from the rest. */
export function paidFromPlan(
  plan: readonly PurseDeduction[],
  characterId: string,
): PaidFrom {
  const from = (mine: boolean): number =>
    plan
      .filter((step) => (step.id === characterId) === mine)
      .reduce((sum, step) => sum + step.paidCopper, 0);
  return { character: from(true), purse: from(false) };
}

export function withPaidFrom(entry: LedgerEntry, from: PaidFrom): LedgerEntry {
  return Object.freeze({ ...entry, paidFrom: from });
}

export function addEntry(ledger: Ledger, entry: LedgerEntry): Ledger {
  if (ledger[entry.id]) throw new Error(`Ledger entry "${entry.id}" exists`);
  return Object.freeze({ ...ledger, [entry.id]: entry });
}

export function updateEntry(
  ledger: Ledger,
  id: string,
  change: (entry: LedgerEntry) => LedgerEntry,
): Ledger {
  const entry = ledger[id];
  if (!entry) throw new Error(`No ledger entry "${id}"`);
  return Object.freeze({ ...ledger, [id]: change(entry) });
}

export function isOpen(entry: LedgerEntry): boolean {
  return OPEN.includes(entry.status);
}

/** A facility's entries still awaiting or locked, oldest first. */
export function openEntriesFor(
  ledger: Ledger,
  facilityId: string,
): readonly LedgerEntry[] {
  return Object.values(ledger)
    .filter((e) => e.facilityId === facilityId && isOpen(e))
    .sort((a, b) => a.createdAt - b.createdAt);
}
