import { MODULE_ID } from "../constants.ts";
import { isOpen, openEntriesFor, type LedgerEntry } from "../domain/ledger.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { awaitingCardData, lockedCardData } from "./chat.ts";
import { flag, FLAG, readLedger } from "./flags.ts";
import { release, type PaymentDeps } from "./payments.ts";
import { clearLocked, lockedOf } from "./room-store.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

type Ledger = Readonly<Record<string, LedgerEntry>>;

function hasCard(entry: LedgerEntry, deps: PaymentDeps): boolean {
  return deps.messages().some((m) => flag(m, FLAG.ledgerId) === entry.id);
}

async function repairLocked(
  character: ActorDocument,
  facility: FacilityItem,
  bastion: ActorDocument,
  deps: PaymentDeps,
): Promise<void> {
  const batch = lockedOf(bastion, facility.id);
  if (!batch) return;
  const entry = readLedger(bastion)[batch.ledgerId];
  if (!entry) {
    await clearLocked(bastion, facility.id);
    deps.port.notify(
      "warn",
      deps.port.localize(`${MODULE_ID}.repair.released`, {
        facility: facility.name,
      }),
    );
    return;
  }
  // Paid or waived before an interruption: deliver what was paid for.
  if (!isOpen(entry)) return release(character, entry, deps);
  if (!hasCard(entry, deps))
    await deps.port.createChatMessage(
      lockedCardData(facility, batch, entry, deps),
    );
}

/** An order waiting for payment always has a card to pay it from. */
async function repairAwaiting(
  facility: FacilityItem,
  ledger: Ledger,
  deps: PaymentDeps,
): Promise<void> {
  const waiting = openEntriesFor(ledger, facility.id).filter(
    (e) => e.status === "awaiting" && e.source === "order",
  );
  for (const entry of waiting)
    if (!hasCard(entry, deps))
      await deps.port.createChatMessage(
        awaitingCardData(facility, entry, deps),
      );
}

/**
 * On the active GM's client at startup: no room stays held without a way
 * out. Rooms whose card is gone get a new one; locked results whose ledger
 * entry is gone are released, with a warning; results paid for before an
 * interruption are delivered. A room waits for payment only while its
 * entry does, so a deleted bastion actor frees every room.
 */
export async function repairRooms(
  characters: readonly ActorDocument[],
  deps: PaymentDeps,
): Promise<void> {
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    if (!bastion) continue;
    for (const item of character.items.filter(isFacility)) {
      const facility = item as FacilityItem;
      await repairLocked(character, facility, bastion, deps);
      await repairAwaiting(facility, readLedger(bastion), deps);
    }
  }
}
