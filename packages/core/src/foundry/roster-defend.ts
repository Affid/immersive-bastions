import { MODULE_ID } from "../constants.ts";
import { creatureRoom } from "../domain/menagerie.ts";
import type { SlotEntry } from "../domain/roster.ts";
import { flag, FLAG } from "./flags.ts";
import { staffRefusal, type RosterDeps, type StaffRefusal } from "./roster.ts";
import { isFacility, loadedActor, type ActorDocument } from "./types.ts";
import { roomKind } from "../domain/room-kind.ts";

/**
 * A Menagerie creature that doesn't defend (docs/PLAN.md 8.4):
 * its owner or the GM keeps it out of attacks, or lets it back in. The
 * attack reads the flag; this only sets it. Kept out of roster.ts so it
 * loads with the Bastion window, not at startup.
 */

export type DefendOutcome = "set" | "gone" | StaffRefusal;

/** The character's own creature in that slot of one of its creature rooms. */
function creatureAt(
  character: ActorDocument,
  slot: SlotEntry,
  deps: RosterDeps,
): ActorDocument | undefined {
  const facility = character.items.get(slot.roomId);
  if (!isFacility(facility) || !creatureRoom(roomKind(facility)))
    return undefined;
  if (facility.system.defenders?.value[slot.index] !== slot.uuid)
    return undefined;
  const actor = loadedActor(deps.port.fromUuidSync(slot.uuid));
  return actor &&
    flag(actor, FLAG.role) === "creature" &&
    flag(actor, FLAG.owner) === character.uuid
    ? actor
    : undefined;
}

/**
 * Whether a creature defends the bastion: false is stored, true clears
 * the flag. Refused like moves and dismissals for an owner away and out
 * of touch or out of commission; the GM may always change it.
 */
export async function setDefending(
  character: ActorDocument,
  slot: SlotEntry,
  defends: boolean,
  deps: RosterDeps,
): Promise<DefendOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const creature = creatureAt(character, slot, deps);
  if (!creature) return "gone";
  if (defends) await creature.unsetFlag(MODULE_ID, FLAG.defends);
  else await creature.setFlag(MODULE_ID, FLAG.defends, false);
  return "set";
}
