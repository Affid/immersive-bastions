import { MODULE_ID } from "../constants.ts";
import {
  hirelingName,
  missingHirelings,
  recruitedDefenders,
} from "../domain/staff.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

const T = `${MODULE_ID}.staff`;
const NAME_PICKS = 1000;

function staffData(
  character: ActorDocument,
  name: string,
  role: "hireling" | "defender",
): object {
  return {
    name,
    type: "npc",
    ownership: { ...character.ownership },
    ...(character.folder ? { folder: character.folder.id } : {}),
    flags: { [MODULE_ID]: { [FLAG.owner]: character.uuid, [FLAG.role]: role } },
  };
}

/**
 * Fills a special facility's hireling slots with new actors, named and
 * owned like the character; the native slots record them. Returns how
 * many were hired. Only the active GM may create actors.
 */
export async function staffFacility(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<number> {
  if (facility.system.type.value !== "special") return 0;
  const value = facility.system.hirelings?.value ?? [];
  const missing = missingHirelings(
    value.length,
    facility.system.hirelings?.max ?? null,
  );
  if (missing === 0) return 0;
  const hired: string[] = [];
  for (let i = 0; i < missing; i++) {
    const name = port.localize(`${T}.hirelingName`, {
      name: hirelingName(port.randomIndex(NAME_PICKS)),
      facility: facility.name,
    });
    hired.push(
      (await port.createActor(staffData(character, name, "hireling"))).uuid,
    );
  }
  await facility.update({ "system.hirelings.value": [...value, ...hired] });
  return missing;
}

/** The one actor a bastion's defenders all refer to, created once. */
async function defenderActor(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): Promise<ActorDocument> {
  const id = flag(bastion, FLAG.defenderActor);
  const found = typeof id === "string" ? port.getActor(id) : undefined;
  if (found && flag(found, FLAG.owner) === character.uuid) return found;
  const name = port.localize(`${T}.defenderName`, { name: character.name });
  const actor = await port.createActor(staffData(character, name, "defender"));
  await bastion.setFlag(MODULE_ID, FLAG.defenderActor, actor.id);
  return actor;
}

/**
 * A Barrack's finished recruit order: up to four defenders, within its
 * capacity, each an entry for the bastion's shared defender actor (so 25
 * defenders aren't 25 actors). Returns how many joined.
 */
export async function recruitDefenders(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<number> {
  const bastion = findBastionActor(character, port);
  const value = facility.system.defenders?.value ?? [];
  const count = recruitedDefenders(
    value.length,
    facility.system.defenders?.max ?? null,
  );
  if (!bastion || count === 0) return 0;
  const defender = await defenderActor(character, bastion, port);
  const added = Array.from({ length: count }, () => defender.uuid);
  await facility.update({ "system.defenders.value": [...value, ...added] });
  return count;
}
