import { MODULE_ID } from "../constants.ts";
import {
  checkCreature,
  MENAGERIE,
  MENAGERIE_SLOTS,
} from "../domain/menagerie.ts";
import { FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { recruitOf } from "./room-store.ts";
import { staffData } from "./staff-data.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * The Menagerie's creatures (docs/PLAN.md, 8.4): a recruit order's
 * creature is copied from its compendium when the order completes, and
 * lives in the Menagerie's defender slots, so attacks count it.
 */

const T = `${MODULE_ID}.menagerie`;

export type CreatureOutcome = "joined" | "unplaced" | "none";

interface CreatureLike {
  readonly type?: unknown;
  readonly name?: unknown;
  readonly system?: {
    readonly traits?: { readonly size?: unknown };
    readonly details?: { readonly cr?: unknown };
  };
}

/** A creature's size and challenge rating, as dnd5e stores them. */
export function creatureTraits(creature: CreatureLike | null | undefined): {
  readonly size: unknown;
  readonly cr: unknown;
} {
  return {
    size: creature?.system?.traits?.size,
    cr: creature?.system?.details?.cr,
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
): CreatureOutcome {
  port.notify(
    "warn",
    port.localize(`${T}.${key}`, { facility: facility.name }),
  );
  return key === "noSpace" ? "unplaced" : "none";
}

/**
 * The finished recruit order of a Menagerie: the creature chosen when it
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
  const traits = creatureTraits(source);
  const refusal = checkCreature(traits, housedSizes(facility, port));
  if (source?.type !== "npc" || refusal === "cr" || refusal === "size")
    return warn(port, "badChoice", facility);
  const name = typeof source.name === "string" ? source.name : choice.name;
  // Only from a compendium the character's players can see.
  const actor = await port.importActor(
    choice.sourceUuid,
    staffData(character, name, "creature"),
    ownerIds(character),
  );
  if (!actor) return warn(port, "badChoice", facility);
  if (refusal === "space") return warn(port, "noSpace", facility);
  const value = facility.system.defenders?.value ?? [];
  await facility.update({ "system.defenders.value": [...value, actor.uuid] });
  return "joined";
}

/**
 * dnd5e draws only `max` defender slots; a Menagerie holds sixteen Small
 * or Medium creatures, so it gets sixteen. The space check is the module's.
 */
export async function widenMenagerie(facility: FacilityItem): Promise<void> {
  if (roomKind(facility) !== MENAGERIE) return;
  if ((facility.system.defenders?.max ?? 0) >= MENAGERIE_SLOTS) return;
  await facility.update({ "system.defenders.max": MENAGERIE_SLOTS });
}
