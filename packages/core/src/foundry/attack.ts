import { MODULE_ID } from "../constants.ts";
import {
  attackDice,
  resolveAttack,
  type AttackDefences,
  type AttackOutcome,
} from "../domain/events.ts";
import { defendsInAttack } from "../domain/menagerie.ts";
import { flag, FLAG, readGuests } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { lieutenantCount } from "./troops.ts";
import {
  isFacility,
  loadedActor,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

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

/** Whether the actor in a slot answers an attack; unknown actors do. */
function defends(
  facility: FacilityItem,
  uuid: string,
  port: FoundryPort,
): boolean {
  const actor = loadedActor(port.fromUuidSync(uuid));
  const character = facility.parent?.uuid;
  if (!actor || !character) return true;
  const traits = {
    role: flag(actor, FLAG.role),
    ownerUuid: flag(actor, FLAG.owner),
    defends: flag(actor, FLAG.defends),
  };
  return defendsInAttack(traits, character, facility.system.type.subtype);
}

/**
 * Who answers an attack, one entry per slot: only facilities that house
 * defenders, less the Menagerie creatures whose owner keeps them out.
 * dnd5e's own count takes every slot; this one is both the count and the
 * pool of victims, so whoever counts can die and nobody else.
 */
function defenderSlots(
  facilities: readonly FacilityItem[],
  port: FoundryPort,
): DefenderSlot[] {
  return facilities
    .filter((facility) => (facility.system.defenders?.max ?? 0) > 0)
    .flatMap((facility) =>
      (facility.system.defenders?.value ?? []).flatMap((uuid, index) =>
        defends(facility, uuid, port) ? [{ facility, index }] : [],
      ),
    );
}

/**
 * Picks `deaths` victims at random among the room defenders and the
 * mercenaries; returns which slots died and how many mercenaries did.
 */
function pickVictims(
  slots: readonly DefenderSlot[],
  mercenaries: number,
  deaths: number,
  port: FoundryPort,
): {
  readonly dead: readonly DefenderSlot[];
  readonly mercenariesLost: number;
} {
  return Array.from({ length: deaths }).reduce<{
    readonly alive: readonly DefenderSlot[];
    readonly dead: readonly DefenderSlot[];
    readonly mercenariesLost: number;
  }>(
    (acc) => {
      const mercenariesLeft = mercenaries - acc.mercenariesLost;
      const pick = port.randomIndex(acc.alive.length + mercenariesLeft);
      const slot = acc.alive[pick];
      if (!slot) return { ...acc, mercenariesLost: acc.mercenariesLost + 1 };
      return {
        alive: acc.alive.filter((_s, i) => i !== pick),
        dead: [...acc.dead, slot],
        mercenariesLost: acc.mercenariesLost,
      };
    },
    { alive: slots, dead: [], mercenariesLost: 0 },
  );
}

/**
 * The module's own creatures among the dead are kept, marked dead, so the
 * roster can show them until they're dismissed.
 */
function deadCreatures(
  dead: readonly DefenderSlot[],
  port: FoundryPort,
): ActorDocument[] {
  return dead.flatMap(({ facility, index }) => {
    const uuid = (facility.system.defenders?.value ?? [])[index];
    const actor = uuid ? loadedActor(port.fromUuidSync(uuid)) : undefined;
    const creature =
      actor !== undefined &&
      flag(actor, FLAG.role) === "creature" &&
      flag(actor, FLAG.owner) === facility.parent?.uuid;
    return creature ? [actor] : [];
  });
}

/** Removes `deaths` defenders picked at random: from rooms, then mercenaries. */
async function removeDefenders(
  slots: readonly DefenderSlot[],
  mercenaries: number,
  deaths: number,
  port: FoundryPort,
): Promise<number> {
  const { dead, mercenariesLost } = pickVictims(
    slots,
    mercenaries,
    deaths,
    port,
  );
  // Read before the slots change; marked after, so a failed mark can't
  // keep the dead in their rooms.
  const creatures = deadCreatures(dead, port);
  const facilities = [...new Set(dead.map((d) => d.facility))];
  for (const facility of facilities) {
    const gone = new Set(
      dead.filter((d) => d.facility === facility).map((d) => d.index),
    );
    const value = (facility.system.defenders?.value ?? []).filter(
      (_u, i) => !gone.has(i),
    );
    await facility.update({ "system.defenders.value": value });
  }
  for (const creature of creatures)
    await creature.setFlag(MODULE_ID, FLAG.status, "dead");
  return mercenaries - mercenariesLost;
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
  const slots = defenderSlots(scene.facilities, port);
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
  walled = false,
): Promise<readonly string[]> {
  const facilities = specialFacilities(character);
  const guests = readGuests(bastion);
  const armory = stockedArmory(facilities);
  const defences: AttackDefences = {
    armoryStocked: armory !== undefined,
    wallsComplete: walled,
    diceReduction: lieutenantCount(facilities),
    guestMonster: guests.monster,
  };
  const { rolls, line } = await rollAttack(defences, port);
  const defenders = defenderSlots(facilities, port).length + guests.mercenaries;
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
