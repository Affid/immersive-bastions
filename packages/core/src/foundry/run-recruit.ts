import { MODULE_ID } from "../constants.ts";
import { checkCreature, creatureRoom } from "../domain/menagerie.ts";
import { checkLieutenant, checkSoldiers } from "../domain/war-room.ts";
import type { QueuedRecruit } from "../domain/week-plan.ts";
import { creatureTraits, housedSizes } from "./creatures.ts";
import { FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import { useWithChoice } from "./recruit-issue.ts";
import { armyOf } from "./troops.ts";
import type { FacilityItem } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A run's replay of a creature room's or War Room's queued recruit
 * (docs/PLAN.md 8.1), on the active GM's client: the choice kept with
 * the order is checked against the room as it is now, saved in the
 * room's `recruit` flag and issued past the picker once. The GM's
 * recording and completion then treat it as an order the owner issued.
 */

const T = `${MODULE_ID}.plan.recruit`;

type QueuedCreature = Extract<QueuedRecruit, { readonly kind: "creature" }>;

/** Why the queued creature can't come now, as a message; none if it can. */
async function creatureRefusal(
  facility: FacilityItem,
  recruit: QueuedCreature,
  port: FoundryPort,
): Promise<string | undefined> {
  const source = (await port.fromUuid(recruit.sourceUuid)) as {
    readonly type?: unknown;
  } | null;
  // The GM's recording takes only an NPC, as dnd5e's browser offers.
  if (source?.type !== "npc")
    return port.localize(`${T}.gone`, { name: recruit.name });
  const room = creatureRoom(roomKind(facility));
  const refusal = checkCreature(
    { ...creatureTraits(source), source: recruit.sourceUuid },
    housedSizes(facility, port),
    room,
  );
  const strings = room?.strings ?? "menagerie";
  return refusal
    ? port.localize(`${MODULE_ID}.${strings}.refusal.${refusal}`)
    : undefined;
}

/** Why the queued troops can't come now, as a key; none if they can. */
function troopRefusal(
  facility: FacilityItem,
  recruit: Exclude<QueuedRecruit, QueuedCreature>,
  port: FoundryPort,
): string | undefined {
  const lieutenants = facility.system.hirelings?.value.length ?? 0;
  if (recruit.kind === "lieutenant") return checkLieutenant(lieutenants);
  const hasArmy = armyOf(facility, port) !== undefined;
  return checkSoldiers({ lieutenants, hasArmy, ...recruit });
}

/** Why the queued recruit can't be issued now, as a message. */
async function refusalOf(
  facility: FacilityItem,
  recruit: QueuedRecruit,
  port: FoundryPort,
): Promise<string | undefined> {
  if (recruit.kind === "creature")
    return creatureRefusal(facility, recruit, port);
  const key = troopRefusal(facility, recruit, port);
  return key
    ? port.localize(`${MODULE_ID}.warRoom.refusal.${key}`, {
        facility: facility.name,
      })
    : undefined;
}

/** The queued recruit if the room is of its kind; none when forged. */
function ofThisRoom(
  facility: FacilityItem,
  recruit: QueuedRecruit | undefined,
): QueuedRecruit | undefined {
  const housesCreatures = creatureRoom(roomKind(facility)) !== undefined;
  return recruit && housesCreatures === (recruit.kind === "creature")
    ? recruit
    : undefined;
}

/**
 * Issues the queued recruit through `use`, or refuses it with a warning
 * saying why (the run then stops to ask the GM). Falsy when not issued;
 * the saved choice is cleared again, and a failure goes on.
 */
export async function useRecruit(
  facility: FacilityItem,
  queued: QueuedRecruit | undefined,
  use: () => Promise<unknown>,
  port: FoundryPort,
): Promise<unknown> {
  const recruit = ofThisRoom(facility, queued);
  if (!recruit) {
    const facilityName = { facility: facility.name };
    port.notify("warn", port.localize(`${T}.noChoice`, facilityName));
    return undefined;
  }
  const refusal = await refusalOf(facility, recruit, port);
  if (refusal) {
    port.notify("warn", refusal);
    return undefined;
  }
  return useWithChoice(facility, FLAG.recruit, recruit, use);
}
