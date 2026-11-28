import { MODULE_ID } from "../constants.ts";
import {
  capturePreset,
  summarize,
  type Placed,
  type PresetSummary,
} from "../domain/preset-plan.ts";
import type { PresetState } from "../domain/preset-state.ts";
import { storedPreset } from "../domain/presets.ts";
import type { PlaceableType } from "../domain/room-geometry.ts";
import { FLAG } from "./flags.ts";
import {
  placedOn,
  regionPresets,
  roomCandidates,
  type PresetRegion,
  type PresetScene,
  type SelectedPlaceable,
} from "./preset-docs.ts";
import type { FoundryPort } from "./port.ts";

/**
 * The GM's side of room presets (docs/PLAN-ROOM-PRESETS.md 4.3): capture a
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

/** Captures the room as it is now as the state's preset. */
export async function captureState(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<PresetSummary> {
  const fresh = new Set<string>();
  const placed: Placed[] = roomCandidates(region, scene, env.selected()).map(
    (c) => {
      const tag = c.tag ?? env.port.randomId();
      if (!c.tag) fresh.add(tag);
      return { id: c.doc.id, type: c.type, tag, look: c.look };
    },
  );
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
  return summarize(preset, placed);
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
      { _id: region.id, [`${PRESETS}.-=${state}`]: null },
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
  const present = new Set(placedOn(scene).map((p) => `${p.type}.${p.tag}`));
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
