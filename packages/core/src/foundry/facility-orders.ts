import type { FacilityItem } from "./types.ts";

/**
 * The orders a facility offers, read from dnd5e's activities: apart from
 * the week plan's queueing, so the Bastion window and the sheet's
 * Bastion tab can name them without it.
 */

interface ActivityLike {
  readonly id: string;
  readonly type: string;
  readonly order?: unknown;
}

interface Activities {
  values(): Iterable<ActivityLike>;
}

export interface FacilityOrder {
  readonly activityId: string;
  readonly order: string;
}

/**
 * Every order the room offers, each by its activity, to issue now. A Vast
 * room has no Enlarge, which dnd5e refuses; a running order or a room
 * shut down keeps its orders, as the card shows those states.
 */
export function orderActivities(
  facility: FacilityItem,
): readonly FacilityOrder[] {
  const { activities, size } = facility.system as {
    activities?: Activities;
    size?: unknown;
  };
  if (typeof activities?.values !== "function") return [];
  return [...activities.values()].flatMap((a) =>
    a.type === "order" &&
    typeof a.order === "string" &&
    !(a.order === "enlarge" && size === "vast")
      ? [{ activityId: a.id, order: a.order }]
      : [],
  );
}
