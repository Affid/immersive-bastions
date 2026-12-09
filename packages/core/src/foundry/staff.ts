import { MODULE_ID } from "../constants.ts";
import { bookDefenders, bookHirelings } from "../domain/book-numbers.ts";
import { NECROPOLIS } from "../domain/faerun-rooms.ts";
import { roomKind } from "../domain/room-kind.ts";
import {
  hirelingName,
  missingHirelings,
  recruitedDefenders,
  staffingTarget,
} from "../domain/staff.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { createSerializer } from "./serial.ts";
import { staffData } from "./staff-data.ts";
import { newLieutenant } from "./troops.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

const T = `${MODULE_ID}.staff`;
const NAME_PICKS = 1000;
/** No room has more hireling slots than this; more is a mistake or a forgery. */
export const MAX_SLOTS = 12;

/** A new hireling for the room; a War Room's are lieutenants. */
export function hireOne(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<ActorDocument> {
  if (roomKind(facility) === WAR_ROOM) return newLieutenant(character, port);
  const name = port.localize(`${T}.hirelingName`, {
    name: hirelingName(port.randomIndex(NAME_PICKS)),
    facility: facility.name,
  });
  return port.createActor(staffData(character, name, "hireling"));
}

/**
 * One staffing at a time per facility, so two never hire for the same
 * slots; the Staff tab's requests wait their turn too (staff-add.ts).
 */
export const staffQueue = createSerializer();

/**
 * Fills a special facility's hireling slots with new actors, named and
 * owned like the character; the native slots record them. Returns how
 * many were hired. Only the active GM may create actors.
 */
export function staffFacility(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<number> {
  if (facility.system.type.value !== "special") return Promise.resolve(0);
  return staffQueue(facility.uuid, async () => {
    const kind = roomKind(facility);
    const own = facility.system.hirelings?.max ?? null;
    // A book room whose item lacks the count gets the book's (8.13).
    const book =
      own === null
        ? bookHirelings(kind, facility.system.size ?? "")
        : undefined;
    const max = Math.min(own ?? book ?? 0, MAX_SLOTS);
    const missing = missingHirelings(
      facility.system.hirelings?.value.length ?? 0,
      staffingTarget(kind, max),
    );
    for (let i = 0; i < missing; i++) {
      const actor = await hireOne(character, facility, port);
      // Recorded at once, so an interruption leaves no unrecorded actor.
      const value = facility.system.hirelings?.value ?? [];
      await facility.update({
        "system.hirelings.value": [...value, actor.uuid],
        [`flags.${MODULE_ID}.${FLAG.staffed}`]: true,
        ...(book === undefined ? {} : { "system.hirelings.max": book }),
      });
    }
    return missing;
  });
}

/**
 * The one actor a bastion's defenders all refer to, created once; a
 * Necropolis's undead have their own.
 */
export async function defenderActor(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
  undead = false,
): Promise<ActorDocument> {
  const key = undead ? FLAG.undeadActor : FLAG.defenderActor;
  const id = flag(bastion, key);
  const found = typeof id === "string" ? port.getActor(id) : undefined;
  if (found && flag(found, FLAG.owner) === character.uuid) return found;
  const name = port.localize(`${T}.${undead ? "undeadName" : "defenderName"}`, {
    name: character.name,
  });
  const actor = await port.createActor(staffData(character, name, "defender"));
  await bastion.setFlag(MODULE_ID, key, actor.id);
  return actor;
}

/**
 * A Barrack's or Necropolis's finished recruit order: up to four
 * defenders, within its capacity, each an entry for the bastion's shared
 * defender actor (so 25 defenders aren't 25 actors). A book room made
 * without its places gets the book's, written with the first. Returns
 * how many joined.
 */
export async function recruitDefenders(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<number> {
  const bastion = findBastionActor(character, port);
  const value = facility.system.defenders?.value ?? [];
  const kind = roomKind(facility);
  const own = facility.system.defenders?.max ?? null;
  const book = own === null ? bookDefenders(kind) : undefined;
  const count = recruitedDefenders(value.length, own ?? book ?? null);
  if (!bastion || count === 0) return 0;
  const defender = await defenderActor(
    character,
    bastion,
    port,
    kind === NECROPOLIS,
  );
  const added = Array.from({ length: count }, () => defender.uuid);
  await facility.update({
    "system.defenders.value": [...value, ...added],
    ...(book === undefined ? {} : { "system.defenders.max": book }),
  });
  return count;
}
