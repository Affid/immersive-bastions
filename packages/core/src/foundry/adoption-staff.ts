import { MODULE_ID } from "../constants.ts";
import { MAX_ADOPTED } from "../domain/adopted-staff.ts";
import type { PlacedActor, PlacedSlot, StaffRow } from "../domain/adoption.ts";
import { ROOM_LIMIT } from "../domain/roster.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import {
  isFacility,
  loadedActor,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * Hand-placed staff for the adoption wizard (docs/PLAN.md 8.10): who sits
 * in a character's slots, which of them the module can link, and the
 * link itself, on the active GM's client.
 */

const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]{1,64}$/;
const SLOTS = ["hirelings", "defenders"] as const;

/** Every slot entry of the character's rooms, at most ROOM_LIMIT a room. */
export function placedSlots(character: ActorDocument): readonly PlacedSlot[] {
  return (character.items.filter(isFacility) as FacilityItem[]).flatMap(
    (facility) =>
      SLOTS.flatMap((slot) =>
        (facility.system[slot]?.value ?? [])
          .slice(0, ROOM_LIMIT)
          .map((uuid) => ({
            facilityId: facility.id,
            subtype: facility.system.type.subtype,
            slot,
            uuid,
          })),
      ),
  );
}

function placedElsewhere(
  character: ActorDocument,
  port: FoundryPort,
): ReadonlySet<string> {
  return new Set(
    port
      .characters()
      .filter((c) => c.uuid !== character.uuid)
      .flatMap((c) => placedSlots(c).map((s) => s.uuid)),
  );
}

/**
 * The actors in those slots that exist. Only a world NPC no other
 * character claims can be linked; a compendium actor can't be flagged.
 */
export function placedActors(
  character: ActorDocument,
  slots: readonly PlacedSlot[],
  port: FoundryPort,
): ReadonlyMap<string, PlacedActor> {
  const elsewhere = placedElsewhere(character, port);
  const uuids = [...new Set(slots.map((s) => s.uuid))];
  return new Map(
    uuids.flatMap((uuid) => {
      const actor = loadedActor(port.fromUuidSync(uuid));
      if (!actor) return [];
      const owner = flag(actor, FLAG.owner);
      const mine = owner === undefined || owner === character.uuid;
      const placed: PlacedActor = {
        uuid,
        linkable: WORLD_ACTOR.test(uuid) && actor.type === "npc" && mine,
        own:
          owner === character.uuid &&
          typeof flag(actor, FLAG.role) === "string",
        elsewhere: elsewhere.has(uuid),
      };
      return [[uuid, placed] as const];
    }),
  );
}

/** Whether the bastion has its shared defender already. */
export function hasSharedDefender(
  character: ActorDocument,
  bastion: ActorDocument,
  port: FoundryPort,
): boolean {
  const id = flag(bastion, FLAG.defenderActor);
  const actor = typeof id === "string" ? port.getActor(id) : undefined;
  return actor !== undefined && flag(actor, FLAG.owner) === character.uuid;
}

function linkedCount(bastion: ActorDocument): number {
  const record = flag(bastion, FLAG.adoptedStaff);
  return typeof record === "object" && record !== null
    ? Object.keys(record).length
    : 0;
}

/**
 * Links an actor as the character's staff: the bastion keeps its
 * ownership from before first, then the actor gets its role and is owned
 * like the character, as the module's own staff are (docs/PLAN.md 7.4).
 */
export async function linkActor(
  character: ActorDocument,
  bastion: ActorDocument,
  row: StaffRow,
  shared: boolean,
  port: FoundryPort,
): Promise<boolean> {
  const actor = loadedActor(port.fromUuidSync(row.uuid));
  if (!actor || linkedCount(bastion) >= MAX_ADOPTED) return false;
  const flags = `flags.${MODULE_ID}`;
  await bastion.update({
    [`${flags}.${FLAG.adoptedStaff}.${actor.id}`]: {
      ownership: { ...actor.ownership },
    },
    ...(shared ? { [`${flags}.${FLAG.defenderActor}`]: actor.id } : {}),
  });
  const removed = Object.keys(actor.ownership).filter(
    (user) => !(user in character.ownership),
  );
  await actor.update({
    ownership: {
      ...character.ownership,
      ...Object.fromEntries(removed.map((user) => [user, deletion()])),
    },
    [`${flags}.${FLAG.owner}`]: character.uuid,
    [`${flags}.${FLAG.role}`]: row.role,
  });
  return true;
}
