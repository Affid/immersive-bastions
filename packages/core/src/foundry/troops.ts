import { MODULE_ID } from "../constants.ts";
import { hirelingName } from "../domain/staff.ts";
import {
  checkLieutenant,
  checkSoldiers,
  readArmy,
  WAR_ROOM,
  type Army,
} from "../domain/war-room.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { recruitOf } from "./room-store.ts";
import { staffData } from "./staff-data.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The War Room's troops (docs/PLAN.md, 8.4): lieutenants are individual
 * actors in its hireling slots, copies of dnd5e's own Warrior Veteran;
 * soldiers are one army actor, a copy of its Guard, with the headcount in
 * a flag on the War Room.
 */

export const LIEUTENANT_SOURCE =
  "Compendium.dnd5e.actors24.Actor.mmWarriorVeteran";
export const GUARD_SOURCE = "Compendium.dnd5e.actors24.Actor.mmGuard000000000";

const T = `${MODULE_ID}.warRoom`;
const NAME_PICKS = 1000;

export type TroopOutcome = "joined" | "none";

/** A copy of `source`, or a plain actor when dnd5e no longer has it. */
async function troop(
  source: string,
  data: object,
  port: FoundryPort,
): Promise<ActorDocument> {
  return (await port.importActor(source, data)) ?? port.createActor(data);
}

export function newLieutenant(
  character: ActorDocument,
  port: FoundryPort,
): Promise<ActorDocument> {
  const name = port.localize(`${T}.lieutenantName`, {
    name: hirelingName(port.randomIndex(NAME_PICKS)),
  });
  return troop(
    LIEUTENANT_SOURCE,
    staffData(character, name, "lieutenant"),
    port,
  );
}

/**
 * The War Room's army, if its actor still exists and is this character's
 * army: the flag is the owner's to write, so a pointer to anyone else's
 * actor is ignored everywhere.
 */
export function armyOf(
  facility: FacilityItem,
  port: FoundryPort,
): Army | undefined {
  const army = readArmy(flag(facility, FLAG.army));
  const actor = army ? port.getActor(army.actorId) : undefined;
  const ours =
    actor !== undefined &&
    flag(actor, FLAG.role) === "army" &&
    flag(actor, FLAG.owner) === facility.parent?.uuid;
  return ours ? army : undefined;
}

function refuse(port: FoundryPort, key: string, facility: FacilityItem) {
  port.notify(
    "warn",
    port.localize(`${T}.refusal.${key}`, { facility: facility.name }),
  );
  return "none" as const;
}

async function addLieutenant(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<TroopOutcome> {
  const before = facility.system.hirelings?.value.length ?? 0;
  const refusal = checkLieutenant(before);
  if (refusal) return refuse(port, refusal, facility);
  const lieutenant = await newLieutenant(character, port);
  // Read again after the copy: the slots may have changed meanwhile.
  const value = facility.system.hirelings?.value ?? [];
  const late = checkLieutenant(value.length);
  if (late) return refuse(port, late, facility);
  await facility.update({
    "system.hirelings.value": [...value, lieutenant.uuid],
  });
  return "joined";
}

async function muster(
  character: ActorDocument,
  facility: FacilityItem,
  soldiers: { readonly count: number; readonly mounted: boolean },
  port: FoundryPort,
): Promise<TroopOutcome> {
  const refusal = checkSoldiers({
    lieutenants: facility.system.hirelings?.value.length ?? 0,
    hasArmy: armyOf(facility, port) !== undefined,
    ...soldiers,
  });
  if (refusal) return refuse(port, refusal, facility);
  const name = port.localize(`${T}.armyName`, { name: character.name });
  const actor = await troop(
    GUARD_SOURCE,
    staffData(character, name, "army"),
    port,
  );
  const army: Army = {
    actorId: actor.id,
    guards: soldiers.count,
    horses: soldiers.mounted ? soldiers.count : 0,
  };
  await facility.setFlag(MODULE_ID, FLAG.army, army);
  return "joined";
}

/**
 * A War Room's finished recruit order: the lieutenant or soldiers chosen
 * when it was issued, checked again here (the flag is the owner's to
 * write). Read once; runs on the active GM's client.
 */
export async function recruitTroops(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<TroopOutcome> {
  const choice = recruitOf(facility, port);
  await facility.unsetFlag(MODULE_ID, FLAG.recruit);
  if (choice?.kind === "lieutenant")
    return addLieutenant(character, facility, port);
  if (choice?.kind === "soldiers")
    return muster(character, facility, choice, port);
  return refuse(port, "noChoice", facility);
}

/** Lieutenants in the bastion: each takes a die off an attack. */
export function lieutenantCount(facilities: readonly FacilityItem[]): number {
  return facilities
    .filter((f) => roomKind(f) === WAR_ROOM)
    .reduce((sum, f) => sum + (f.system.hirelings?.value.length ?? 0), 0);
}
