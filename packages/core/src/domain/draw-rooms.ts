/**
 * Drawing rooms on a scene (docs/PLAN-PLAY-FIXES.md 8): which of a
 * character's facilities have no room on the scene a GM views, the queue
 * of facilities the drawing mode works through, and what the Facilities
 * tab and the end notice say, as language keys under
 * `immersive-bastions.draw.` and their values.
 */

export interface Words {
  readonly key: string;
  readonly data: Readonly<Record<string, string>>;
}

/** A facility to draw a room for. */
export interface DrawEntry {
  readonly uuid: string;
  readonly name: string;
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

/** The facilities a drawing works through, one region each. */
export interface DrawQueue {
  /** The scene's name, for the end notice. */
  readonly scene: string;
  readonly entries: readonly DrawEntry[];
  /** The entry being drawn; the number of entries once done. */
  readonly at: number;
  /** The names of the facilities that got a room. */
  readonly drawn: readonly string[];
  readonly skipped: readonly string[];
}

export function drawQueue(
  scene: string,
  entries: readonly DrawEntry[],
): DrawQueue {
  return { scene, entries, at: 0, drawn: [], skipped: [] };
}

/** The facility the next region is for; none once done. */
export function current(queue: DrawQueue): DrawEntry | undefined {
  return queue.entries[queue.at];
}

/** The queue once the current facility got its room. */
export function markDrawn(queue: DrawQueue): DrawQueue {
  const entry = current(queue);
  if (!entry) return queue;
  return { ...queue, at: queue.at + 1, drawn: [...queue.drawn, entry.name] };
}

/** The queue once the current facility is left out. */
export function markSkipped(queue: DrawQueue): DrawQueue {
  const entry = current(queue);
  if (!entry) return queue;
  return {
    ...queue,
    at: queue.at + 1,
    skipped: [...queue.skipped, entry.name],
  };
}

/** The banner's facility and where it is in the queue, counting from one. */
export function bannerWords(
  queue: DrawQueue,
):
  | { readonly name: string; readonly at: string; readonly total: string }
  | undefined {
  const entry = current(queue);
  if (!entry) return undefined;
  return {
    name: entry.name,
    at: String(queue.at + 1),
    total: String(queue.entries.length),
  };
}

function drawnWords(queue: DrawQueue): Words {
  const { scene, drawn } = queue;
  const names = drawn.join(", ");
  if (drawn.length === 0) return { key: "drawnNone", data: { scene } };
  if (drawn.length === 1) return { key: "drawnOne", data: { scene, names } };
  return {
    key: "drawnMany",
    data: { scene, count: String(drawn.length), names },
  };
}

/**
 * The notice when the drawing ends: the rooms drawn, the facilities
 * skipped, and those left when it was stopped early.
 */
export function endWords(queue: DrawQueue): readonly Words[] {
  const left = queue.entries.slice(queue.at).map((e) => e.name);
  return [
    drawnWords(queue),
    ...(queue.skipped.length > 0
      ? [{ key: "skipped", data: { names: queue.skipped.join(", ") } }]
      : []),
    ...(left.length > 0
      ? [{ key: "notDrawn", data: { names: left.join(", ") } }]
      : []),
  ];
}
