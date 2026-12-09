/**
 * Drawing rooms on a scene (docs/PLAN-PLAY-FIXES.md 8): the queue of
 * facilities the drawing mode works through, and what its end notice says,
 * as language keys under `immersive-bastions.draw.` and their values. What
 * the Facilities tab says is in `draw-place.ts`: the tab and the mode load
 * from different chunks, so they share no file.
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
