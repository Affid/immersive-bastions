import { readBastionVisits } from "./flags.ts";
import { isFacility, type ActorDocument } from "./types.ts";

/**
 * The casters visiting a character's bastion (docs/PLAN.md 8.6), each by
 * its room, for the Bastion window and the Turn Console.
 */

export interface RoomVisit {
  readonly id: string;
  readonly room: string;
  readonly daysLeft: number;
}

/** The visits on the bastion; rooms that are gone are left out. */
export function roomVisits(
  character: ActorDocument,
  bastion: ActorDocument | undefined,
): readonly RoomVisit[] {
  if (!bastion) return [];
  return Object.entries(readBastionVisits(bastion)).flatMap(([id, visit]) => {
    const facility = character.items.get(id);
    return isFacility(facility)
      ? [{ id, room: facility.name, daysLeft: visit.daysLeft }]
      : [];
  });
}
