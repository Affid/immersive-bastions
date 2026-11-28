import { MODULE_ID } from "../constants.ts";
import {
  capturePreset,
  summarize,
  type Placed,
  type PresetSummary,
} from "../domain/preset-plan.ts";
import type { PresetState } from "../domain/preset-state.ts";
import type { Preset } from "../domain/presets.ts";
import { MAX_ENTRIES, storedPreset } from "../domain/presets.ts";
import type { PlaceableType } from "../domain/room-geometry.ts";
import { FLAG } from "./flags.ts";
import {
  placedOn,
  playerTest,
  regionPresets,
  roomCandidates,
  type PresetRegion,
  type PresetScene,
  type SelectedPlaceable,
} from "./preset-docs.ts";
import type { FoundryPort } from "./port.ts";
import { deletion } from "./deletion.ts";

/**
 * The GM's side of room presets (docs/PLAN.md 8.8): capture a
 * state from the room as it is, clear it, forget placeables that are gone.
 * Every write goes through one `modifyBatch` call with `isUndo: true`, so
 * the GM's Ctrl+Z doesn't take the tags or presets back.
 */

export interface PresetEnv {
  readonly port: FoundryPort;
  /** The world's scenes. */
  readonly scenes: () => readonly PresetScene[];
  /** Foundry's `foundry.documents.modifyBatch`. */
  readonly modifyBatch: (operations: readonly object[]) => Promise<unknown>;
  /** What the GM has selected on the canvas. */
  readonly selected: () => readonly SelectedPlaceable[];
  readonly onError: (error: unknown) => void;
}

const PRESETS = `flags.${MODULE_ID}.${FLAG.presets}`;

export interface CaptureResult {
  readonly summary: PresetSummary;
  /** Placeables past the limit, neither tagged nor recorded. */
  readonly skipped: number;
  /** Whether the region holds the new capture afterwards. */
  readonly saved: boolean;
}

/** One update operation, kept out of the canvas undo history. */
export function updateOperation(
  scene: PresetScene,
  documentName: PlaceableType | "Region",
  updates: readonly object[],
): object {
  return {
    action: "update",
    documentName,
    parent: scene,
    updates,
    isUndo: true,
  };
}

function tagUpdates(
  placed: readonly Placed[],
  fresh: ReadonlySet<string>,
): ReadonlyMap<PlaceableType, readonly object[]> {
  const byType = new Map<PlaceableType, object[]>();
  for (const p of placed) {
    if (!fresh.has(p.tag)) continue;
    const list = byType.get(p.type) ?? [];
    byType.set(p.type, [
      ...list,
      { _id: p.id, [`flags.${MODULE_ID}.${FLAG.tag}`]: p.tag },
    ]);
  }
  return byType;
}

/** Whether the region holds the capture: Foundry only shows a notice on failure. */
function holds(region: PresetRegion, state: PresetState, preset: Preset) {
  const stored = regionPresets(region).presets[state];
  const tags = (p: Preset): string => Object.keys(p.entries).sort().join();
  return (
    stored?.capturedAt === preset.capturedAt && tags(stored) === tags(preset)
  );
}

/** Captures the room as it is now as the state's preset. */
export async function captureState(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<CaptureResult> {
  const candidates = roomCandidates(
    region,
    scene,
    env.selected(),
    playerTest(env.port),
  );
  const taken = candidates.slice(0, MAX_ENTRIES);
  const fresh = new Set<string>();
  const placed: Placed[] = taken.map((c) => {
    const tag = c.tag ?? env.port.randomId();
    if (!c.tag) fresh.add(tag);
    return { id: c.doc.id, type: c.type, tag, look: c.look };
  });
  const preset = capturePreset(placed, env.port.worldTime());
  const tags = [...tagUpdates(placed, fresh)].map(([type, updates]) =>
    updateOperation(scene, type, updates),
  );
  await env.modifyBatch([
    ...tags,
    updateOperation(scene, "Region", [
      { _id: region.id, [`${PRESETS}.${state}`]: storedPreset(preset) },
    ]),
  ]);
  return {
    summary: summarize(preset, placed),
    skipped: candidates.length - taken.length,
    saved: holds(region, state, preset),
  };
}

/** Removes the state's capture. */
export async function clearState(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<void> {
  await env.modifyBatch([
    updateOperation(scene, "Region", [
      { _id: region.id, [`${PRESETS}.${state}`]: deletion() },
    ]),
  ]);
}

/** Drops the state's entries whose placeables are no longer on the scene. */
export async function forgetMissing(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<void> {
  const preset = regionPresets(region).presets[state];
  if (!preset) return;
  const present = new Set(
    placedOn(scene, playerTest(env.port)).map((p) => `${p.type}.${p.tag}`),
  );
  const entries = Object.fromEntries(
    Object.entries(preset.entries).filter(([tag, e]) =>
      present.has(`${e.type}.${tag}`),
    ),
  );
  await env.modifyBatch([
    updateOperation(scene, "Region", [
      {
        _id: region.id,
        [`${PRESETS}.${state}`]: storedPreset({ ...preset, entries }),
      },
    ]),
  ]);
}
