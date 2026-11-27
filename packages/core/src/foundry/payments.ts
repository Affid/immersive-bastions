import { MODULE_ID } from "../constants.ts";
import {
  isOpen,
  transition,
  type LedgerEntry,
  type LedgerStatus,
} from "../domain/ledger.ts";
import {
  COPPER_PER_GOLD,
  deductFromPurses,
  EMPTY_COINS,
  toCopper,
  type Purse,
} from "../domain/money.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deliver } from "./delivery.ts";
import {
  FLAG,
  isAwaitingPayment,
  readLedger,
  readLockedBatch,
} from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
} from "./types.ts";

export interface PaymentDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  /** The order cards and the module's cards, to mirror a payment on. */
  readonly messages: () => readonly ChatMessageDocument[];
}

export type SettleOutcome = "settled" | "short" | "missing";

/**
 * Where a bastion's costs are paid from, in order: the owner's own
 * coins, then the bastion's purse. Players pay only from their own
 * character and its bastion (owner's decision, 2026-11-27).
 */
export function pursesFor(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
): readonly Purse[] {
  return [character, ...(bastion ? [bastion] : [])].map((actor) => ({
    id: actor.uuid,
    coins: { ...EMPTY_COINS, ...actor.system.currency },
  }));
}

export function availableCopper(purses: readonly Purse[]): number {
  return purses.reduce((sum, p) => sum + toCopper(p.coins), 0);
}

async function mirrorOnOrderCard(
  entry: LedgerEntry,
  deps: PaymentDeps,
): Promise<void> {
  const card = deps
    .messages()
    .find((m) => m.getFlag(MODULE_ID, FLAG.ledgerId) === entry.id);
  if (card?.type === "bastionOrder")
    await card.update({ "system.costs.paid": true });
}

/** What a settled entry releases: the frozen order, or the locked results. */
async function release(
  character: ActorDocument,
  entry: LedgerEntry,
  status: LedgerStatus,
  deps: PaymentDeps,
): Promise<void> {
  const facility = character.items.get(entry.facilityId);
  if (!isFacility(facility)) return;
  const paid = status === "paid" || status === "waived";
  if (isAwaitingPayment(facility))
    await facility.unsetFlag(MODULE_ID, FLAG.awaitingPayment);
  // Mirror dnd5e's own flag while the paid order still runs; after it
  // completes, a stale flag would block issuing the same order again.
  const { progress } = facility.system;
  if (paid && progress.max && progress.order === entry.order)
    await facility.update({ "system.progress.paid": true });
  const batch = readLockedBatch(facility);
  if (batch?.ledgerId === entry.id) {
    await facility.unsetFlag(MODULE_ID, FLAG.lockedBatch);
    const target =
      deps.settings().deliveryTarget === "owner" ? "owner" : "bastion";
    if (paid)
      await deliver(
        { target, items: batch.items, gold: 0 },
        character,
        facility,
        deps.port,
      );
  }
  if (paid) await mirrorOnOrderCard(entry, deps).catch(() => undefined);
}

async function settle(
  character: ActorDocument,
  entryId: string,
  status: LedgerStatus,
  deps: PaymentDeps,
  payerUuid?: string,
): Promise<SettleOutcome> {
  const bastion = findBastionActor(character, deps.port);
  const entry = bastion ? readLedger(bastion)[entryId] : undefined;
  if (!bastion || !entry || !isOpen(entry)) return "missing";
  const settled = transition(entry, status, deps.port.worldTime(), payerUuid);
  await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entryId}`, settled);
  await release(character, settled, status, deps);
  return "settled";
}

/** Pays an open entry from the owner's coins, then the bastion's purse. */
export async function payEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  const bastion = findBastionActor(character, deps.port);
  const entry = bastion ? readLedger(bastion)[entryId] : undefined;
  if (!bastion || !entry || !isOpen(entry)) return "missing";
  const plan = deductFromPurses(
    pursesFor(character, bastion),
    entry.amountGp * COPPER_PER_GOLD,
  );
  if (!plan) return "short";
  for (const step of plan) {
    const actor = step.id === character.uuid ? character : bastion;
    await actor.update({ "system.currency": step.coins });
  }
  return settle(character, entryId, "paid", deps, character.uuid);
}

/** The GM lets an entry go without payment. */
export function waiveEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  return settle(character, entryId, "waived", deps);
}

/** The owner gives up locked results instead of paying for them. */
export function forfeitEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  return settle(character, entryId, "forfeited", deps);
}
