import { MODULE_ID } from "../constants.ts";
import {
  planApply,
  type ApplyPlan,
  type Placed,
} from "../domain/preset-plan.ts";
import { chooseState, type PresetState } from "../domain/preset-state.ts";
import type { PlaceableType } from "../domain/room-geometry.ts";
import { FLAG } from "./flags.ts";
import { updateOperation, type PresetEnv } from "./preset-capture.ts";
import {
  placedOn,
  regionApplied,
  regionPresets,
  type PresetRegion,
  type PresetScene,
} from "./preset-docs.ts";
import type { FoundryPort } from "./port.ts";
import { facilityOfRegion, facilityPresetState } from "./rooms.ts";

/**
 * Showing room presets (docs/PLAN-ROOM-PRESETS.md 4.4): each linked room
 * takes the preset of its state, by the fallbacks, on every scene. What
 * changes on every scene goes in one `modifyBatch` call with `isUndo:
 * true`, together with each region's `presetApplied`, so a failed batch
 * leaves the old state marked and the next change tries again.
 */

interface RoomChange {
  readonly region: PresetRegion;
  readonly state: PresetState;
  readonly plan: ApplyPlan;
}

/** The preset state the room's facility should show now, if it has one. */
export function chosenState(
  region: PresetRegion,
  port: FoundryPort,
): PresetState | undefined {
  const facility = facilityOfRegion(region, port);
  if (!facility) return undefined;
  const available = new Set(Object.keys(regionPresets(region).presets));
  return chooseState(facilityPresetState(facility, port), available);
}

function roomChange(
  region: PresetRegion,
  port: FoundryPort,
  placed: () => readonly Placed[],
  shown?: PresetState,
): RoomChange | undefined {
  const state = shown ?? chosenState(region, port);
  const preset = state ? regionPresets(region).presets[state] : undefined;
  if (!state || !preset) return undefined;
  if (!shown && state === regionApplied(region)) return undefined;
  return { region, state, plan: planApply(preset, placed()) };
}

/** The scene's operations: placeables by type, each once, then the regions. */
function sceneOperations(
  scene: PresetScene,
  changes: readonly RoomChange[],
): readonly object[] {
  const byType = new Map<PlaceableType, Map<unknown, object>>();
  for (const { plan } of changes)
    for (const [type, updates] of Object.entries(plan.updates)) {
      const byId =
        byType.get(type as PlaceableType) ?? new Map<unknown, object>();
      for (const u of updates) byId.set(u._id, { ...byId.get(u._id), ...u });
      byType.set(type as PlaceableType, byId);
    }
  const regions = changes.map((c) => ({
    _id: c.region.id,
    [`flags.${MODULE_ID}.${FLAG.presetApplied}`]: c.state,
  }));
  return [
    ...[...byType].map(([type, byId]) =>
      updateOperation(scene, type, [...byId.values()]),
    ),
    updateOperation(scene, "Region", regions),
  ];
}

function sceneChanges(
  scene: PresetScene,
  env: PresetEnv,
): readonly RoomChange[] {
  let placed: readonly Placed[] | undefined;
  const lazy = (): readonly Placed[] => (placed ??= placedOn(scene));
  return scene.regions.contents.flatMap((region) => {
    try {
      const change = roomChange(region, env.port, lazy);
      return change ? [change] : [];
    } catch (error: unknown) {
      // One broken room doesn't keep the others from changing.
      env.onError(error);
      return [];
    }
  });
}

/**
 * Gives every linked room whose state changed its preset, on every scene;
 * how many rooms changed.
 */
export async function applyPresets(env: PresetEnv): Promise<number> {
  const perScene = env
    .scenes()
    .map((scene) => ({ scene, changes: sceneChanges(scene, env) }))
    .filter((s) => s.changes.length > 0);
  const operations = perScene.flatMap((s) =>
    sceneOperations(s.scene, s.changes),
  );
  if (operations.length > 0) await env.modifyBatch(operations);
  return perScene.reduce((sum, s) => sum + s.changes.length, 0);
}

/** Shows one state's preset in one room now, whatever the room is doing. */
export async function showPreset(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<void> {
  const change = roomChange(region, env.port, () => placedOn(scene), state);
  if (change) await env.modifyBatch(sceneOperations(scene, [change]));
}
