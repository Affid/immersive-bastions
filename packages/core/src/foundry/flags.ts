import { MODULE_ID } from "../constants.ts";
import type { LockedBatch } from "../domain/completion.ts";
import type { Ledger, LedgerEntry } from "../domain/ledger.ts";
import { START_TURN, type TurnState } from "../domain/turns.ts";
import type { FlagDocument } from "./types.ts";

/** Bumped when stored data changes shape; migrations key off it. */
export const SCHEMA_VERSION = 1;

export const FLAG = {
  schemaVersion: "schemaVersion",
  /** On a character: the id of its bastion actor. */
  bastionActor: "bastionActor",
  /** On a bastion actor: the uuid of the character that owns it. */
  owner: "ownerUuid",
  /** On a bastion actor's container: the uuid of its facility. */
  facility: "facilityUuid",
  /** On a bastion actor's container: the general storage. */
  general: "general",
  /** On a facility: an issued order waits for payment. */
  awaitingPayment: "awaitingPayment",
  /** On a facility: finished results wait for payment. */
  lockedBatch: "lockedBatch",
  ledger: "ledger",
  turn: "turn",
  /** On a delivered item: what it was made from, for stacking. */
  source: "sourceUuid",
  /** On an order card: its ledger entry. */
  ledgerId: "ledgerId",
  /** On the module's own chat messages: what kind they are. */
  card: "card",
} as const;

export function flag(doc: FlagDocument, key: string): unknown {
  return doc.getFlag(MODULE_ID, key);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function isEntry(value: unknown): value is LedgerEntry {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.facilityId === "string" &&
    typeof value.amountGp === "number" &&
    typeof value.status === "string" &&
    typeof value.createdAt === "number"
  );
}

/** The ledger in a document's flags; malformed entries are left out. */
export function readLedger(doc: FlagDocument): Ledger {
  const stored = flag(doc, FLAG.ledger);
  if (!isRecord(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).filter(([, v]) => isEntry(v)),
  ) as Ledger;
}

export function readTurn(doc: FlagDocument): TurnState {
  const stored = flag(doc, FLAG.turn);
  if (
    isRecord(stored) &&
    typeof stored.index === "number" &&
    (typeof stored.lastTurnAt === "number" || stored.lastTurnAt === null)
  )
    return { index: stored.index, lastTurnAt: stored.lastTurnAt };
  return START_TURN;
}

export function readLockedBatch(doc: FlagDocument): LockedBatch | undefined {
  const stored = flag(doc, FLAG.lockedBatch);
  if (
    isRecord(stored) &&
    Array.isArray(stored.items) &&
    typeof stored.ledgerId === "string" &&
    typeof stored.completedAt === "number"
  )
    return stored as unknown as LockedBatch;
  return undefined;
}

export function isAwaitingPayment(doc: FlagDocument): boolean {
  return flag(doc, FLAG.awaitingPayment) === true;
}
