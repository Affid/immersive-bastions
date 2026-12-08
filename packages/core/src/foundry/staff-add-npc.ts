import { MODULE_ID } from "../constants.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { PackAccess } from "./live-packs.ts";
import type { FoundryPort } from "./port.ts";
import { staffData } from "./staff-data.ts";
import {
  isFacility,
  loadedActor,
  type ActorDocument,
  type FacilityItem,
} from "./types.ts";

/**
 * The NPC an owner adds to a free hireling place (docs/PLAN-PLAY-FIXES.md
 * 11), checked on the active GM's client. A world NPC goes in as it is:
 * linked, with no flags and its ownership left alone, so dismissing it
 * never deletes it. One from a compendium is copied in as the
 * character's hireling, owned like the character and filed with its staff.
 */

export interface NpcDeps {
  readonly port: FoundryPort;
  /** Whether the user sees the world actor (Observer or more). */
  readonly userSees: (userId: string, actor: ActorDocument) => boolean;
  /** What the user may do in a compendium pack. */
  readonly packAccess: PackAccess;
}

export type NpcRefusal = "gone" | "not-npc" | "unseen" | "taken";

/** How to get the NPC's uuid into the facility, once it has room. */
export interface NpcSource {
  readonly make: () => Promise<string | undefined>;
}

/** In a facility's hireling or defender slots, in any bastion. */
function placed(uuid: string, port: FoundryPort): boolean {
  return port
    .characters()
    .some((character) =>
      (character.items.filter(isFacility) as FacilityItem[]).some(
        ({ system }) =>
          system.hirelings?.value.includes(uuid) === true ||
          system.defenders?.value.includes(uuid) === true,
      ),
    );
}

/**
 * Someone else's: the module's actor for another use or character, or
 * already working somewhere. Only the character's own hireling with no
 * facility, not on its way out, comes back.
 */
function taken(
  actor: ActorDocument,
  character: ActorDocument,
  port: FoundryPort,
): boolean {
  const owner = flag(actor, FLAG.owner);
  const role = flag(actor, FLAG.role);
  const status = flag(actor, FLAG.status);
  const own =
    owner === character.uuid &&
    role === "hireling" &&
    status !== "departed" &&
    status !== "dead";
  if ((owner !== undefined || role !== undefined) && !own) return true;
  return placed(actor.uuid, port);
}

function worldNpc(
  character: ActorDocument,
  uuid: string,
  caller: Caller,
  deps: NpcDeps,
): NpcSource | NpcRefusal {
  const actor = loadedActor(deps.port.fromUuidSync(uuid));
  if (!actor) return "gone";
  if (actor.type !== "npc") return "not-npc";
  if (!caller.isGM && !deps.userSees(caller.id, actor)) return "unseen";
  if (taken(actor, character, deps.port)) return "taken";
  return { make: () => Promise.resolve(actor.uuid) };
}

interface PackSource {
  readonly type?: unknown;
  readonly name?: unknown;
  readonly pack?: unknown;
}

async function packNpc(
  character: ActorDocument,
  uuid: string,
  caller: Caller,
  deps: NpcDeps,
): Promise<NpcSource | NpcRefusal> {
  const source = (await deps.port.fromUuid(uuid)) as PackSource | null;
  if (!source) return "gone";
  if (source.type !== "npc") return "not-npc";
  const pack = typeof source.pack === "string" ? source.pack : "";
  if (!caller.isGM && deps.packAccess(pack, caller.id) === "none")
    return "unseen";
  const name =
    typeof source.name === "string"
      ? source.name
      : deps.port.localize(`${MODULE_ID}.roster.unknown`);
  const viewers = caller.isGM ? [] : [caller.id];
  return {
    make: async () =>
      (
        await deps.port.importActor(
          uuid,
          staffData(character, name, "hireling"),
          viewers,
        )
      )?.uuid,
  };
}

/** The NPC named by the request, or why it can't be added. */
export function npcSource(
  character: ActorDocument,
  uuid: string,
  caller: Caller,
  deps: NpcDeps,
): Promise<NpcSource | NpcRefusal> {
  return uuid.startsWith("Compendium.")
    ? packNpc(character, uuid, caller, deps)
    : Promise.resolve(worldNpc(character, uuid, caller, deps));
}
