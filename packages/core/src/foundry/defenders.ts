import { MODULE_ID } from "../constants.ts";
import { defendsInAttack } from "../domain/menagerie.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import {
  isFacility,
  loadedActor,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The bastion's defenders as attacks and Request for Aid count them
 * (docs/PLAN.md 8.4, 8.7): one entry per slot, less Menagerie creatures
 * taken off defence, plus guest mercenaries; and how the dead are removed.
 */

export function specialFacilities(character: ActorDocument): FacilityItem[] {
  return character.items
    .filter(isFacility)
    .map((i) => i as FacilityItem)
    .filter((f) => f.system.type.value === "special");
}

export interface DefenderSlot {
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
  return defendsInAttack(traits, character, roomKind(facility));
}

/**
 * Who answers an attack, one entry per slot: only facilities that house
 * defenders, less the Menagerie creatures whose owner keeps them out.
 * dnd5e's own count takes every slot; this one is both the count and the
 * pool of victims, so whoever counts can die and nobody else.
 */
export function defenderSlots(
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
export function pickVictims(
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

/**
 * Takes the dead out of their rooms; the module's own creatures among
 * them are marked dead after, so a failed mark can't keep them in a room.
 */
export async function buryDefenders(
  dead: readonly DefenderSlot[],
  port: FoundryPort,
): Promise<void> {
  // Read before the slots change.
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
}

/** Removes `deaths` defenders picked at random: from rooms, then mercenaries. */
export async function removeDefenders(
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
  await buryDefenders(dead, port);
  return mercenaries - mercenariesLost;
}

export async function shutDownOne(
  facilities: readonly FacilityItem[],
  port: FoundryPort,
): Promise<string> {
  const open = facilities.filter((f) => !f.system.disabled);
  const target = open[port.randomIndex(open.length)];
  if (!target) return "";
  await target.update({ "system.disabled": true });
  return target.name;
}

export function stockedArmory(
  facilities: readonly FacilityItem[],
): FacilityItem | undefined {
  return facilities.find(
    (f) => roomKind(f) === "armory" && f.system.trade?.stock?.stocked === true,
  );
}
