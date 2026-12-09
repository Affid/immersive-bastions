import type { Words } from "./draw-rooms.ts";

/**
 * Where facilities are on the map (docs/PLAN-PLAY-FIXES.md 8), for the
 * Facilities tab: which of a character's facilities have no room on the
 * scene a GM views, and the tab's lines about it, as language keys under
 * `immersive-bastions.draw.` and their values.
 */

/** The scene a GM views, and the facilities with a room on it. */
export interface ViewedScene {
  readonly name: string;
  readonly bound: ReadonlySet<string>;
}

/** The facilities with no room among `bound`, in the order given. */
export function undrawn<T extends { readonly uuid: string }>(
  facilities: readonly T[],
  bound: ReadonlySet<string>,
): readonly T[] {
  return facilities.filter((f) => !bound.has(f.uuid));
}

/** How many of a character's facilities have no room on the scene yet. */
export function undrawnWords(
  scene: string,
  left: number,
  total: number,
): Words {
  if (left === 0) return { key: "allDrawn", data: { scene } };
  if (left === 1)
    return { key: "undrawnOne", data: { scene, total: String(total) } };
  return {
    key: "undrawn",
    data: { scene, count: String(left), total: String(total) },
  };
}

/** The scene a GM views, and whether the facility has a room on it. */
export interface Viewed {
  readonly name: string;
  readonly here: boolean;
}

/** Where a facility is on the map: the scenes of its rooms, each once. */
export function placeWords(
  scenes: readonly string[],
  viewed: Viewed | undefined,
): Words {
  const names = [...new Set(scenes)].join(", ");
  if (!names)
    return viewed
      ? { key: "place.notHere", data: { scene: viewed.name } }
      : { key: "place.none", data: {} };
  if (!viewed || viewed.here)
    return { key: "place.on", data: { scenes: names } };
  return {
    key: "place.elsewhere",
    data: { scenes: names, scene: viewed.name },
  };
}
