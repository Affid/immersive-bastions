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
  type PurseDeduction,
} from "../domain/money.ts";
import { ownCoinsUsable } from "../domain/payment.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { deliver } from "./delivery.ts";
import { FLAG, readLedger, readPresence } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { clearLocked, lockedOf } from "./room-store.ts";
import type { ModuleSettings } from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
} from "./types.ts";

export interface PaymentDeps {
  readonly port: FoundryPort;
  readonly settings: () => ModuleSettings;
  /** The order cards and the module's cards, to mirror a payment on. */
  readonly messages: () => readonly ChatMessageDocument[];
  readonly isGM: () => boolean;
  /** Whether this user may pay for the character: its owner or a GM. */
  readonly canManage: (character: ActorDocument) => boolean;
  readonly onError: (error: unknown) => void;
}

export type SettleOutcome =
  "settled" | "short" | "short-away" | "missing" | "forbidden" | "busy";

/** Whether the owner's own coins may pay now (see `ownCoinsUsable`). */
export function ownCoinsAllowed(
  bastion: ActorDocument | undefined,
  awayPaysFromPurse: boolean,
): boolean {
  const away = bastion ? readPresence(bastion).away : false;
  return ownCoinsUsable(away, awayPaysFromPurse);
}

/**
 * Where a bastion's costs are paid from, in order: the owner's own
 * coins, then the bastion's purse. Players pay only from their own
 * character and its bastion (owner's decision, 2026-11-27). While the
 * owner is away, only the purse, when the table says so (setting).
 */
export function pursesFor(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
  awayPaysFromPurse: boolean,
): readonly Purse[] {
  const own = ownCoinsAllowed(bastion, awayPaysFromPurse);
  return [...(own ? [character] : []), ...(bastion ? [bastion] : [])].map(
    (actor) => ({
      id: actor.uuid,
      coins: { ...EMPTY_COINS, ...actor.system.currency },
    }),
  );
}

export function availableCopper(purses: readonly Purse[]): number {
  return purses.reduce((sum, p) => sum + toCopper(p.coins), 0);
}

/** Entries being settled on this client, so a second click waits. */
const settling = new Set<string>();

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

async function deliverBatch(
  character: ActorDocument,
  facility: FacilityItem,
  entry: LedgerEntry,
  deps: PaymentDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  const batch = lockedOf(bastion, facility.id);
  if (!bastion || batch?.ledgerId !== entry.id) return;
  const target =
    deps.settings().deliveryTarget === "bastion" ? "bastion" : "owner";
  if (entry.status !== "forfeited")
    await deliver(
      { target, items: batch.items, gold: 0 },
      character,
      facility,
      deps.port,
    );
  // Only after delivery: if it failed, the batch is still there to retry.
  await clearLocked(bastion, facility.id);
}

/** What a settled entry releases: the frozen order, or the locked results. */
export async function release(
  character: ActorDocument,
  entry: LedgerEntry,
  deps: PaymentDeps,
): Promise<void> {
  const facility = character.items.get(entry.facilityId);
  if (!isFacility(facility)) return;
  const paid = entry.status === "paid" || entry.status === "waived";
  // The room is free once its entry is settled: nothing to unset.
  // Mirror dnd5e's own flag while the paid order still runs; after it
  // completes, a stale flag would block issuing the same order again.
  const { progress } = facility.system;
  if (paid && progress.max && progress.order === entry.order)
    await facility.update({ "system.progress.paid": true });
  await deliverBatch(character, facility, entry, deps);
  if (paid) await mirrorOnOrderCard(entry, deps).catch(deps.onError);
}

function openEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): { bastion: ActorDocument; entry: LedgerEntry } | undefined {
  const bastion = findBastionActor(character, deps.port);
  const entry = bastion ? readLedger(bastion)[entryId] : undefined;
  return bastion && entry && isOpen(entry) ? { bastion, entry } : undefined;
}

async function guarded(
  entryId: string,
  run: () => Promise<SettleOutcome>,
): Promise<SettleOutcome> {
  if (settling.has(entryId)) return "busy";
  settling.add(entryId);
  try {
    return await run();
  } finally {
    settling.delete(entryId);
  }
}

async function settleWithoutMoney(
  character: ActorDocument,
  entryId: string,
  status: LedgerStatus,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  const open = openEntry(character, entryId, deps);
  if (!open) return "missing";
  const settled = transition(open.entry, status, deps.port.worldTime());
  await open.bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entryId}`, settled);
  await release(character, settled, deps);
  return "settled";
}

/**
 * Moves the coins of a payment plan. The character's coins go first; the
 * bastion's purse then changes in one update with `changes` (the ledger
 * entry, say), and if that fails the character's coins are put back.
 */
export async function applyPayment(
  character: ActorDocument,
  bastion: ActorDocument,
  plan: readonly PurseDeduction[],
  changes: object,
): Promise<void> {
  const fromCharacter = plan.find((step) => step.id === character.uuid);
  const fromBastion = plan.find((step) => step.id === bastion.uuid);
  const before = { ...EMPTY_COINS, ...character.system.currency };
  if (fromCharacter)
    await character.update({ "system.currency": fromCharacter.coins });
  try {
    await bastion.update({
      ...(fromBastion ? { "system.currency": fromBastion.coins } : {}),
      ...changes,
    });
  } catch (error: unknown) {
    if (fromCharacter) await character.update({ "system.currency": before });
    throw error;
  }
}

/** Takes the coins and records the payment (see `applyPayment`). */
async function takePayment(
  character: ActorDocument,
  bastion: ActorDocument,
  entry: LedgerEntry,
  deps: PaymentDeps,
  purses = pursesFor(character, bastion, deps.settings().awayPaysFromPurse),
): Promise<SettleOutcome> {
  const { awayPaysFromPurse } = deps.settings();
  const plan = deductFromPurses(purses, entry.amountGp * COPPER_PER_GOLD);
  if (!plan)
    return ownCoinsAllowed(bastion, awayPaysFromPurse) ? "short" : "short-away";
  const settled: LedgerEntry = {
    ...transition(entry, "paid", deps.port.worldTime(), character.uuid),
    // The owner's share, so a cancel gives each its coins back.
    paidFrom: plan.find((step) => step.id === character.uuid)?.paidCopper ?? 0,
  };
  await applyPayment(character, bastion, plan, {
    [`flags.${MODULE_ID}.${FLAG.ledger}.${entry.id}`]: settled,
  });
  await release(character, settled, deps);
  return "settled";
}

/**
 * Pays an open entry from the owner's coins, then the bastion's purse;
 * from the purse only while the owner is away, if the table says so.
 */
export function payEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  if (!deps.canManage(character)) return Promise.resolve("forbidden");
  return guarded(entryId, () => {
    const open = openEntry(character, entryId, deps);
    if (!open) return Promise.resolve("missing");
    return takePayment(character, open.bastion, open.entry, deps);
  });
}

/**
 * Where upkeep is paid from: the bastion's purse first, since bastion
 * income feeds the troops, then the owner's coins (purse only while away).
 */
export function upkeepPurses(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: Pick<PaymentDeps, "settings">,
): readonly Purse[] {
  const { awayPaysFromPurse } = deps.settings();
  return [...pursesFor(character, bastion, awayPaysFromPurse)].reverse();
}

/** Pays an upkeep entry, purse first; the active GM's own work. */
export function payUpkeep(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  return guarded(entryId, () => {
    const open = openEntry(character, entryId, deps);
    if (!open) return Promise.resolve("missing");
    const purses = upkeepPurses(character, open.bastion, deps);
    return takePayment(character, open.bastion, open.entry, deps, purses);
  });
}

/** The GM lets an entry go without payment. */
export function waiveEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  if (!deps.isGM()) return Promise.resolve("forbidden");
  return guarded(entryId, () =>
    settleWithoutMoney(character, entryId, "waived", deps),
  );
}

/** The owner gives up locked results instead of paying for them. */
export function forfeitEntry(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  if (!deps.canManage(character)) return Promise.resolve("forbidden");
  return guarded(entryId, () => {
    const open = openEntry(character, entryId, deps);
    const facility = open
      ? character.items.get(open.entry.facilityId)
      : undefined;
    // Only finished, locked results can be forfeited, never a cost still
    // to come: that would make the order free.
    if (
      !open ||
      !isFacility(facility) ||
      lockedOf(open.bastion, facility.id)?.ledgerId !== entryId
    )
      return Promise.resolve("missing");
    return settleWithoutMoney(character, entryId, "forfeited", deps);
  });
}
