import { MODULE_ID } from "../constants.ts";
import {
  attackDice,
  resolveAttack,
  type AttackDefences,
  type AttackOutcome,
} from "../domain/events.ts";
import { FLAG, readGuests } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

const T = `${MODULE_ID}.events.attack`;

function specialFacilities(character: ActorDocument): FacilityItem[] {
  return character.items
    .filter(isFacility)
    .map((i) => i as FacilityItem)
    .filter((f) => f.system.type.value === "special");
}

interface DefenderSlot {
  readonly facility: FacilityItem;
  readonly index: number;
}

function defenderSlots(facilities: readonly FacilityItem[]): DefenderSlot[] {
  return facilities.flatMap((facility) =>
    (facility.system.defenders?.value ?? []).map((_uuid, index) => ({
      facility,
      index,
    })),
  );
}

/** Removes `deaths` defenders picked at random: from rooms, then mercenaries. */
async function removeDefenders(
  slots: readonly DefenderSlot[],
  mercenaries: number,
  deaths: number,
  port: FoundryPort,
): Promise<number> {
  const remaining = [...slots];
  const removed = new Map<FacilityItem, Set<number>>();
  let mercenariesLeft = mercenaries;
  for (let i = 0; i < deaths; i++) {
    const pick = port.randomIndex(remaining.length + mercenariesLeft);
    const slot = remaining[pick];
    if (!slot) {
      mercenariesLeft -= 1;
      continue;
    }
    remaining.splice(pick, 1);
    removed.set(
      slot.facility,
      (removed.get(slot.facility) ?? new Set()).add(slot.index),
    );
  }
  for (const [facility, indexes] of removed) {
    const value = (facility.system.defenders?.value ?? []).filter(
      (_u, i) => !indexes.has(i),
    );
    await facility.update({ "system.defenders.value": value });
  }
  return mercenariesLeft;
}

async function shutDownOne(
  facilities: readonly FacilityItem[],
  port: FoundryPort,
): Promise<string> {
  const open = facilities.filter((f) => !f.system.disabled);
  const target = open[port.randomIndex(open.length)];
  if (!target) return "";
  await target.update({ "system.disabled": true });
  return target.name;
}

function stockedArmory(
  facilities: readonly FacilityItem[],
): FacilityItem | undefined {
  return facilities.find(
    (f) =>
      f.system.type.subtype === "armory" &&
      f.system.trade?.stock?.stocked === true,
  );
}

async function rollAttack(
  defences: AttackDefences,
  port: FoundryPort,
): Promise<{ readonly rolls: readonly number[]; readonly line: string }> {
  const { count, faces } = attackDice(defences);
  const formula = `${String(count)}d${String(faces)}`;
  const rolls = count > 0 ? (await port.roll(formula)).dice : [];
  const line = port.localize(`${T}.rolled`, {
    dice: formula,
    rolls: rolls.join(", ") || "-",
  });
  return { rolls, line };
}

interface AttackScene {
  readonly facilities: readonly FacilityItem[];
  readonly armory: FacilityItem | undefined;
  readonly bastion: ActorDocument;
}

/** Applies an attack's losses: defenders, a damaged room, the Armory. */
async function applyLosses(
  scene: AttackScene,
  outcome: AttackOutcome,
  port: FoundryPort,
): Promise<readonly string[]> {
  const guests = readGuests(scene.bastion);
  const slots = defenderSlots(scene.facilities);
  const mercenaries = await removeDefenders(
    slots,
    guests.mercenaries,
    outcome.deaths,
    port,
  );
  if (mercenaries !== guests.mercenaries)
    await scene.bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      mercenaries,
    });
  const lines = [
    port.localize(`${T}.deaths`, { count: String(outcome.deaths) }),
  ];
  if (outcome.facilityShutDown) {
    const name = await shutDownOne(scene.facilities, port);
    if (name) lines.push(port.localize(`${T}.shutDown`, { facility: name }));
  }
  if (outcome.armoryExpended && scene.armory) {
    await scene.armory.update({ "system.trade.stock.stocked": false });
    lines.push(port.localize(`${T}.armory`));
  }
  return lines;
}

/**
 * An Attack event: 6d6 (d8s with a stocked Armory), a defender lost for
 * each 1, a random special facility shut down when none are left, and
 * the Armory's stock used up. Returns lines for the event card.
 */
export async function applyAttack(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<readonly string[]> {
  const facilities = specialFacilities(character);
  const guests = readGuests(bastion);
  const armory = stockedArmory(facilities);
  const defences: AttackDefences = {
    armoryStocked: armory !== undefined,
    wallsComplete: false,
    diceReduction: 0,
    guestMonster: guests.monster,
  };
  const { rolls, line } = await rollAttack(defences, port);
  const defenders = defenderSlots(facilities).length + guests.mercenaries;
  const outcome = resolveAttack(defences, rolls, defenders);
  if (outcome.guestMonsterLeaves) {
    await bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      monster: false,
    });
    return [line, port.localize(`${T}.monster`)];
  }
  return [
    line,
    ...(await applyLosses({ facilities, armory, bastion }, outcome, port)),
  ];
}

export { specialFacilities };
