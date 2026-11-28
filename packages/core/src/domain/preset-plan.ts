import { lookUpdate, type Look } from "./preset-look.ts";
import { MAX_ENTRIES, type Preset, type PresetEntry } from "./presets.ts";
import type { PlaceableType } from "./room-geometry.ts";

/**
 * Capturing a room and showing a preset again (docs/PLAN-ROOM-PRESETS.md
 * 4.3 to 4.5), as pure data: what a capture records, and which placeables
 * to update so the room takes a preset's look.
 */

/** A tagged placeable on the region's scene, and its look now. */
export interface Placed {
  readonly id: string;
  readonly type: PlaceableType;
  readonly tag: string;
  /** Undefined when its data can't be read as a look. */
  readonly look: Look | undefined;
}

/** One update per placeable, `{ _id, ...dotted changes }`, by type. */
export type TypeUpdates = Readonly<
  Partial<Record<PlaceableType, readonly Readonly<Record<string, unknown>>[]>>
>;

export interface ApplyPlan {
  readonly updates: TypeUpdates;
  /** Entries whose tag no placeable of that type carries. */
  readonly missing: number;
  /** Entries whose tag more than one placeable of that type carries. */
  readonly duplicates: number;
}

export interface PresetSummary {
  readonly counts: Readonly<Partial<Record<PlaceableType, number>>>;
  readonly missing: number;
  readonly duplicates: number;
}

/** The placeables by type and tag, to look entries up at once. */
function byTypeAndTag(
  placed: readonly Placed[],
): ReadonlyMap<string, readonly Placed[]> {
  const index = new Map<string, Placed[]>();
  for (const p of placed) {
    const key = `${p.type}.${p.tag}`;
    index.set(key, [...(index.get(key) ?? []), p]);
  }
  return index;
}

/**
 * The updates that give the room a preset's look, and what's amiss.
 * Given the preset shown last, fields changed by hand since then stay.
 */
export function planApply(
  preset: Preset,
  placed: readonly Placed[],
  previous?: Preset,
): ApplyPlan {
  const index = byTypeAndTag(placed);
  let updates: TypeUpdates = {};
  let missing = 0;
  let duplicates = 0;
  for (const [tag, entry] of Object.entries(preset.entries)) {
    const found = index.get(`${entry.type}.${tag}`) ?? [];
    if (found.length === 0) missing += 1;
    if (found.length > 1) duplicates += 1;
    const last = previous?.entries[tag];
    const before = last?.type === entry.type ? last.look : undefined;
    for (const p of found) {
      const changes = lookUpdate(entry.type, entry.look, p.look, before);
      if (!changes) continue;
      const list = updates[entry.type] ?? [];
      updates = {
        ...updates,
        [entry.type]: [...list, { _id: p.id, ...changes }],
      };
    }
  }
  return { updates, missing, duplicates };
}

/**
 * A preset from the room as it is: each tag's first readable look, at most
 * the limit of placeables.
 */
export function capturePreset(placed: readonly Placed[], at: number): Preset {
  const entries = new Map<string, PresetEntry>();
  for (const p of placed) {
    if (entries.size >= MAX_ENTRIES) break;
    if (p.look && !entries.has(p.tag))
      entries.set(p.tag, { type: p.type, look: p.look });
  }
  return { capturedAt: at, entries: Object.fromEntries(entries) };
}

/** A preset's entries by type, and its missing and doubled tags. */
export function summarize(
  preset: Preset,
  placed: readonly Placed[],
): PresetSummary {
  const { missing, duplicates } = planApply(preset, placed);
  const counts: Partial<Record<PlaceableType, number>> = {};
  for (const entry of Object.values(preset.entries))
    counts[entry.type] = (counts[entry.type] ?? 0) + 1;
  return { counts, missing, duplicates };
}
