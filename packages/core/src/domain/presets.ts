import { readLook, type Look } from "./preset-look.ts";
import { isPresetState, type PresetState } from "./preset-state.ts";
import { PLACEABLE_TYPES, type PlaceableType } from "./room-geometry.ts";

/**
 * A room's presets, kept on its scene region (docs/PLAN-ROOM-PRESETS.md
 * 4.2): by state, the look of each captured placeable, found by its tag.
 * A preset's entries are stored as a list, because Foundry replaces arrays
 * on update but merges objects, so a new capture replaces the old one.
 * Only GMs write them, but they are read with limits, and anything
 * malformed is dropped and counted, so a broken flag never breaks the
 * GM's client.
 */

/** Most placeables one preset records. */
export const MAX_ENTRIES = 200;

export interface PresetEntry {
  readonly type: PlaceableType;
  readonly look: Look;
}

export interface Preset {
  /** World time of the capture, in seconds. */
  readonly capturedAt: number;
  /** By tag. */
  readonly entries: Readonly<Record<string, PresetEntry>>;
}

export type Presets = Readonly<Partial<Record<PresetState, Preset>>>;

/** A preset as stored on the region. */
export interface StoredPreset {
  readonly capturedAt: number;
  readonly entries: readonly (PresetEntry & { readonly tag: string })[];
}

export interface ReadPresets {
  readonly presets: Presets;
  /** States, entries and looks dropped as malformed or over the limit. */
  readonly dropped: number;
}

/** Foundry's random ids: sixteen letters and digits. */
const TAG = /^[A-Za-z0-9]{16}$/;

export function isTag(value: unknown): value is string {
  return typeof value === "string" && TAG.test(value);
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isType = (value: unknown): value is PlaceableType =>
  PLACEABLE_TYPES.some((t) => t === value);

function readEntry(raw: unknown): (PresetEntry & { tag: string }) | undefined {
  if (!isRecord(raw) || !isTag(raw.tag) || !isType(raw.type)) return undefined;
  const look = readLook(raw.type, raw.look);
  return look ? { tag: raw.tag, type: raw.type, look } : undefined;
}

/** Read entries by tag, the first of a repeated tag kept. */
function byTag(
  list: readonly unknown[],
): Readonly<Record<string, PresetEntry>> {
  const entries = new Map<string, PresetEntry>();
  for (const raw of list) {
    const entry = readEntry(raw);
    if (entry && !entries.has(entry.tag))
      entries.set(entry.tag, { type: entry.type, look: entry.look });
  }
  return Object.fromEntries(entries);
}

function readPreset(raw: unknown): { preset?: Preset; dropped: number } {
  const capturedAt = isRecord(raw) ? raw.capturedAt : undefined;
  const list = isRecord(raw) ? raw.entries : undefined;
  if (typeof capturedAt !== "number" || !Number.isFinite(capturedAt))
    return { dropped: 1 };
  if (!Array.isArray(list)) return { dropped: 1 };
  const entries = byTag(list.slice(0, MAX_ENTRIES));
  return {
    preset: { capturedAt, entries },
    dropped: list.length - Object.keys(entries).length,
  };
}

/** A preset as stored on the region: its entries as a list. */
export function storedPreset(preset: Preset): StoredPreset {
  return {
    capturedAt: preset.capturedAt,
    entries: Object.entries(preset.entries).map(([tag, entry]) => ({
      tag,
      type: entry.type,
      look: entry.look,
    })),
  };
}

/** A region's stored presets, checked. */
export function readPresets(raw: unknown): ReadPresets {
  if (!isRecord(raw)) return { presets: {}, dropped: 0 };
  let dropped = 0;
  const presets = Object.entries(raw).flatMap(([state, value]) => {
    if (!isPresetState(state)) {
      dropped += 1;
      return [];
    }
    const read = readPreset(value);
    dropped += read.dropped;
    return read.preset ? [[state, read.preset] as const] : [];
  });
  return { presets: Object.fromEntries(presets), dropped };
}

/** The state a region last showed, checked. */
export function readAppliedState(raw: unknown): PresetState | undefined {
  return isPresetState(raw) ? raw : undefined;
}
