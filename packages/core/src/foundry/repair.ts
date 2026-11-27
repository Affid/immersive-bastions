import { MODULE_ID } from "../constants.ts";
import { isOpen, openEntriesFor, type LedgerEntry } from "../domain/ledger.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { awaitingCardData, lockedCardData } from "./chat.ts";
import {
  flag,
  FLAG,
  isAwaitingPayment,
  readLedger,
  readLockedBatch,
} from "./flags.ts";
import { release, type PaymentDeps } from "./payments.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

function hasCard(entry: LedgerEntry, deps: PaymentDeps): boolean {
  return deps.messages().some((m) => flag(m, FLAG.ledgerId) === entry.id);
}

async function unfreeze(
  facility: FacilityItem,
  deps: PaymentDeps,
): Promise<void> {
  await facility.unsetFlag(MODULE_ID, FLAG.awaitingPayment);
  await facility.unsetFlag(MODULE_ID, FLAG.lockedBatch);
  deps.port.notify(
    "warn",
    deps.port.localize(`${MODULE_ID}.repair.released`, {
      facility: facility.name,
    }),
  );
}

async function repairLocked(
  character: ActorDocument,
  facility: FacilityItem,
  entry: LedgerEntry | undefined,
  deps: PaymentDeps,
): Promise<void> {
  const batch = readLockedBatch(facility);
  if (!batch) return;
  if (!entry) return unfreeze(facility, deps);
  // Paid or waived before an interruption: deliver what was paid for.
  if (!isOpen(entry)) return release(character, entry, deps);
  if (!hasCard(entry, deps))
    await deps.port.createChatMessage(
      lockedCardData(facility, batch, entry, deps),
    );
}

async function repairAwaiting(
  facility: FacilityItem,
  ledger: Readonly<Record<string, LedgerEntry>>,
  deps: PaymentDeps,
): Promise<void> {
  if (!isAwaitingPayment(facility)) return;
  const entry = openEntriesFor(ledger, facility.id).find(
    (e) => e.status === "awaiting",
  );
  if (!entry) return unfreeze(facility, deps);
  if (!hasCard(entry, deps))
    await deps.port.createChatMessage(awaitingCardData(facility, entry, deps));
}

/**
 * On the active GM's client at startup: no room stays frozen without a
 * way out. Rooms whose card is gone get a new one; rooms whose ledger
 * entry is gone (the bastion actor was deleted) are released, with a
 * warning; results paid for before an interruption are delivered.
 */
export async function repairRooms(
  characters: readonly ActorDocument[],
  deps: PaymentDeps,
): Promise<void> {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    const ledger = bastion ? readLedger(bastion) : {};
    for (const item of character.items.filter(isFacility)) {
      const facility = item as FacilityItem;
      const batch = readLockedBatch(facility);
      await repairLocked(
        character,
        facility,
        batch ? ledger[batch.ledgerId] : undefined,
        deps,
      );
      await repairAwaiting(facility, ledger, deps);
    }
  }
}
