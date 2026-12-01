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

/** Every order the room offers, each by its activity, to issue now. */
export function orderActivities(
  facility: FacilityItem,
): readonly FacilityOrder[] {
  const { activities } = facility.system as { activities?: Activities };
  if (typeof activities?.values !== "function") return [];
  return [...activities.values()].flatMap((a) =>
    a.type === "order" && typeof a.order === "string"
      ? [{ activityId: a.id, order: a.order }]
      : [],
  );
}
