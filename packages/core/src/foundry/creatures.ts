import { MODULE_ID } from "../constants.ts";
import {
  checkCreature,
  creatureRoom,
  MENAGERIE_SLOTS,
  type CreatureRoom,
} from "../domain/menagerie.ts";
import { FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { recruitOf } from "./room-store.ts";
import { staffData } from "./staff-data.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The creature rooms' creatures (docs/PLAN.md 8.4, the Grove 8.13): a
 * recruit order's creature is copied from its compendium when the order
 * completes, and lives in the room's defender slots, so attacks count it.
 */

const T = `${MODULE_ID}.menagerie`;

export type CreatureOutcome = "joined" | "unplaced" | "none";

interface CreatureLike {
  readonly type?: unknown;
  readonly name?: unknown;
  readonly system?: {
    readonly traits?: { readonly size?: unknown };
    readonly details?: {
      readonly cr?: unknown;
      readonly type?: { readonly value?: unknown };
    };
  };
}

/** A creature's size, challenge rating and type, as dnd5e stores them. */
export function creatureTraits(creature: CreatureLike | null | undefined): {
  readonly size: unknown;
  readonly cr: unknown;
  readonly type: unknown;
} {
  return {
    size: creature?.system?.traits?.size,
    cr: creature?.system?.details?.cr,
    type: creature?.system?.details?.type?.value,
  };
}

/** The sizes of the creatures a Menagerie houses; unknown when unloaded. */
export function housedSizes(
  facility: FacilityItem,
  port: FoundryPort,
): readonly (string | undefined)[] {
  return (facility.system.defenders?.value ?? []).map((uuid) => {
    const { size } = creatureTraits(
      port.fromUuidSync(uuid) as CreatureLike | undefined,
    );
    return typeof size === "string" ? size : undefined;
  });
}

const OWNER = 3;

/** The users who own the character (the "default" level isn't a user). */
function ownerIds(character: ActorDocument): readonly string[] {
  return Object.entries(character.ownership)
    .filter(([user, level]) => user !== "default" && level >= OWNER)
    .map(([user]) => user);
}

function warn(
  port: FoundryPort,
  key: string,
  facility: FacilityItem,
  room?: CreatureRoom,
): CreatureOutcome {
  const strings = room ? `${MODULE_ID}.${room.strings}` : T;
  port.notify(
    "warn",
    port.localize(`${strings}.${key}`, { facility: facility.name }),
  );
  return key === "noSpace" ? "unplaced" : "none";
}

/**
 * A room whose places grow (the Construct Forge, which the book gives no
 * limit) gets a place for each creature that joins; never fewer.
 */
function grownPlaces(
  facility: FacilityItem,
  room: CreatureRoom | undefined,
  count: number,
): Readonly<Record<string, number>> {
  const max = facility.system.defenders?.max ?? 0;
  return room?.listed && count > max ? { "system.defenders.max": count } : {};
}

/**
 * The finished recruit order of a creature room: the creature chosen when it
 * was issued, checked again against its source (the flag is the owner's
 * to write). Read once; runs on the active GM's client.
 */
export async function recruitCreature(
  character: ActorDocument,
  facility: FacilityItem,
  port: FoundryPort,
): Promise<CreatureOutcome> {
  const choice = recruitOf(facility, port);
  await facility.unsetFlag(MODULE_ID, FLAG.recruit);
  if (choice?.kind !== "creature") return warn(port, "noChoice", facility);
  const source = (await port.fromUuid(
    choice.sourceUuid,
  )) as CreatureLike | null;
  const traits = { ...creatureTraits(source), source: choice.sourceUuid };
  const room = creatureRoom(roomKind(facility));
  const refusal = checkCreature(traits, housedSizes(facility, port), room);
  if (source?.type !== "npc" || (refusal && refusal !== "space"))
    return warn(port, "badChoice", facility, room);
  const name = typeof source.name === "string" ? source.name : choice.name;
  // Only from a compendium the character's players can see.
  const actor = await port.importActor(
    choice.sourceUuid,
    staffData(character, name, "creature"),
    ownerIds(character),
  );
  if (!actor) return warn(port, "badChoice", facility, room);
  if (refusal === "space") return warn(port, "noSpace", facility, room);
  const value = [...(facility.system.defenders?.value ?? []), actor.uuid];
  await facility.update({
    "system.defenders.value": value,
    ...grownPlaces(facility, room, value.length),
  });
  return "joined";
}

/**
 * dnd5e draws only `max` defender slots; a Menagerie holds sixteen Small
 * or Medium creatures and a Grove sixteen Tiny, so each gets sixteen. The
 * space check is the module's. A Construct Forge's places grow instead.
 */
export async function widenMenagerie(facility: FacilityItem): Promise<void> {
  const room = creatureRoom(roomKind(facility));
  if (!room || room.listed) return;
  if ((facility.system.defenders?.max ?? 0) >= MENAGERIE_SLOTS) return;
  await facility.update({ "system.defenders.max": MENAGERIE_SLOTS });
}
