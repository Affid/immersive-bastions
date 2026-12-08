import { freeHirelingSlots, type RoomSlots } from "../domain/roster.ts";
import { WAR_ROOM } from "../domain/war-room.ts";
import {
  readRoster,
  staffRefusal,
  type MoveOutcome,
  type RosterData,
  type RosterDeps,
} from "./roster.ts";
import type { ActorDocument } from "./types.ts";

/**
 * A hireling of the module's with no facility goes into one with a free
 * place (docs/PLAN-PLAY-FIXES.md 11): from its "Move to" list or dragged
 * onto the facility. On the owner's client, like moves.
 */

/** The facilities with a free hireling place, as the roster counts them. */
export const freeRooms = (data: RosterData): readonly RoomSlots[] =>
  data.rooms.filter((r) => freeHirelingSlots(r) > 0);

/** One of the module's hirelings with no facility, not on its way out. */
export function placeable(data: RosterData, uuid: string): boolean {
  const person = data.people.get(uuid);
  return (
    data.unplaced.includes(uuid) &&
    person?.role === "hireling" &&
    person.status === null
  );
}

/** Places the hireling, checked against the roster as it is now. */
export async function placeUnplaced(
  character: ActorDocument,
  uuid: string,
  roomId: string,
  deps: RosterDeps,
): Promise<MoveOutcome> {
  const refused = staffRefusal(character, deps);
  if (refused) return refused;
  const data = readRoster(character, deps);
  const room = data.rooms.find((r) => r.id === roomId);
  if (!room || !placeable(data, uuid)) return "gone";
  if (freeHirelingSlots(room) === 0)
    return room.subtype === WAR_ROOM ? "fixed" : "full";
  await character.updateEmbeddedDocuments("Item", [
    { _id: room.id, "system.hirelings.value": [...room.hirelings, uuid] },
  ]);
  return "moved";
}
