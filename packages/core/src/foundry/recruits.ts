import { GUILDHALL } from "../domain/guild.ts";
import { GROVE, MENAGERIE } from "../domain/menagerie.ts";
import { TELEPORTATION_CIRCLE } from "../domain/visit-read.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import { recruitCreature } from "./creatures.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import { recruitDefenders } from "./staff.ts";
import { recruitTroops } from "./troops.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

export interface RecruitDeps {
  readonly port: FoundryPort;
  /** The auto-staffing setting, which covers the Barrack's free defenders. */
  readonly autoStaff: () => boolean;
  /** GM-only work: the Teleportation Circle's roll, a guild's result. */
  readonly services: LoadServices;
  /** The character's owners and the GMs, for the circle's and guild's cards. */
  readonly recipients: (character: ActorDocument) => readonly string[];
}

/** Recruits whose result comes from the GM's chunk. */
const IN_GM_CHUNK: ReadonlySet<string> = new Set([
  TELEPORTATION_CIRCLE,
  GUILDHALL,
  GROVE,
]);

/**
 * Loads the GM's chunk before a recruit that needs it is marked done, so
 * a failed load leaves the order to be tried again; other rooms load
 * nothing.
 */
export async function readyForRecruit(
  facility: FacilityItem,
  services: () => Promise<unknown>,
): Promise<void> {
  if (IN_GM_CHUNK.has(roomKind(facility))) await services();
}

/**
 * A finished recruit order (docs/PLAN.md, 8.4), on the active GM's client:
 * a Barrack's defenders, a Menagerie's creature, a War Room's lieutenant
 * or soldiers, a Teleportation Circle's roll for a caster, a Guildhall's
 * assignment (8.6) and an Emerald Enclave Grove's d2 (8.13), the last
 * three in the GM's chunk. dnd5e itself does
 * nothing for any recruit.
 */
export async function recruitDone(
  facility: FacilityItem,
  deps: RecruitDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const subtype = roomKind(facility);
  if (subtype === "barrack" && deps.autoStaff())
    await recruitDefenders(character, facility, deps.port);
  else if (subtype === MENAGERIE)
    await recruitCreature(character, facility, deps.port);
  else if (subtype === WAR_ROOM)
    await recruitTroops(character, facility, deps.port);
  else if (subtype === TELEPORTATION_CIRCLE)
    await (await deps.services()).circleDone(facility, deps);
  else if (subtype === GUILDHALL)
    await (await deps.services()).guildDone(facility, deps);
  else if (subtype === GROVE)
    await (await deps.services()).groveDone(facility, deps);
}
