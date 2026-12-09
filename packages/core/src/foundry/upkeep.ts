import { MODULE_ID } from "../constants.ts";
import { createEntry, type LedgerEntry } from "../domain/ledger.ts";
import { COPPER_PER_GOLD } from "../domain/money.ts";
import { upkeepGp } from "../domain/war-room.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import { escapeHtml, goldText } from "./html.ts";
import {
  availableCopper,
  payUpkeep,
  upkeepPurses,
  waiveEntry,
  type PaymentDeps,
  type SettleOutcome,
} from "./payments.ts";
import { armyOf } from "./troops.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The War Room's upkeep (docs/PLAN.md, 8.2): each advance charges its
 * army 1 gp a day for each guard and each horse into the ledger, paid at
 * once from the purse, then the owner's coins. What can't be paid waits on
 * a card where the GM disbands the army or keeps it, waiving the rest.
 */

export interface UpkeepDeps extends PaymentDeps {
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
}

const T = `${MODULE_ID}.cards.upkeep`;

async function record(
  bastion: ActorDocument,
  facility: FacilityItem,
  amountGp: number,
  deps: UpkeepDeps,
): Promise<LedgerEntry> {
  const entry = createEntry({
    id: deps.port.randomId(),
    facilityId: facility.id,
    source: "upkeep",
    amountGp,
    status: "awaiting",
    createdAt: deps.port.worldTime(),
  });
  await bastion.setFlag(MODULE_ID, `${FLAG.ledger}.${entry.id}`, entry);
  return entry;
}

function unfedCard(
  character: ActorDocument,
  facility: FacilityItem,
  entry: LedgerEntry,
  deps: UpkeepDeps,
): object {
  const text = deps.port.localize(`${T}.text`, {
    facility: escapeHtml(facility.name),
    gold: goldText(entry.amountGp),
  });
  return {
    speaker: { actor: character.id, alias: facility.name },
    whisper: [...deps.recipients(character)],
    content: `<div class="immersive-bastions-card"><p>${text}</p></div>`,
    flags: {
      [MODULE_ID]: {
        [FLAG.card]: "upkeep",
        [FLAG.ledgerId]: entry.id,
        actorUuid: character.uuid,
      },
    },
  };
}

async function feed(
  character: ActorDocument,
  bastion: ActorDocument,
  facility: FacilityItem,
  amountGp: number,
  deps: UpkeepDeps,
): Promise<void> {
  const purses = upkeepPurses(character, bastion, deps);
  const affordable = Math.floor(availableCopper(purses) / COPPER_PER_GOLD);
  const paidGp = Math.min(amountGp, affordable);
  if (paidGp > 0) {
    const paid = await record(bastion, facility, paidGp, deps);
    if (!(await settled(character, paid, deps)))
      await deps.port.createChatMessage(
        unfedCard(character, facility, paid, deps),
      );
  }
  if (paidGp === amountGp) return;
  const owed = await record(bastion, facility, amountGp - paidGp, deps);
  await deps.port.createChatMessage(unfedCard(character, facility, owed, deps));
}

/** Pays the entry; one that couldn't be paid stays open for the card. */
async function settled(
  character: ActorDocument,
  entry: LedgerEntry,
  deps: UpkeepDeps,
): Promise<boolean> {
  try {
    return (await payUpkeep(character, entry.id, deps)) === "settled";
  } catch (error: unknown) {
    deps.onError(error);
    return false;
  }
}

/** Charges each War Room's army for `days` days; active GM only. */
export async function chargeUpkeep(
  character: ActorDocument,
  days: number,
  deps: UpkeepDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion || days <= 0) return;
  for (const facility of character.items.filter(isFacility) as FacilityItem[]) {
    const army = armyOf(facility, deps.port);
    const amountGp = army ? upkeepGp(days, army) : 0;
    if (amountGp > 0) await feed(character, bastion, facility, amountGp, deps);
  }
}

/** The GM disbands an unfed army: what it was owed is waived. */
export async function disbandUnfed(
  character: ActorDocument,
  entryId: string,
  deps: PaymentDeps,
): Promise<SettleOutcome> {
  if (!deps.isGM()) return "forbidden";
  const bastion = findBastionActor(character, deps.port);
  const entry = bastion
    ? (flag(bastion, `${FLAG.ledger}.${entryId}`) as LedgerEntry | undefined)
    : undefined;
  const outcome = await waiveEntry(character, entryId, deps);
  if (outcome !== "settled" || !entry) return outcome;
  const facility = character.items.get(entry.facilityId);
  const army = isFacility(facility) ? armyOf(facility, deps.port) : undefined;
  if (!isFacility(facility) || !army) return outcome;
  await facility.unsetFlag(MODULE_ID, FLAG.army);
  const actor = deps.port.getActor(army.actorId);
  if (actor && flag(actor, FLAG.role) === "army") await actor.delete?.();
  return outcome;
}
