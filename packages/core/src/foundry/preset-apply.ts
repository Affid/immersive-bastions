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
  playerTest,
  regionApplied,
  regionPresets,
  type PresetRegion,
  type PresetScene,
} from "./preset-docs.ts";
import type { FoundryPort } from "./port.ts";
import { facilityOfRegion, facilityPresetState } from "./rooms.ts";

/**
 * Showing room presets (docs/PLAN-ROOM-PRESETS.md 4.4): each linked room
 * takes the preset of its state, by the fallbacks, on every scene. Each
 * scene's changes go in one `modifyBatch` call with `isUndo: true`,
 * together with its regions' `presetApplied`, so a failed batch leaves
 * the old state marked and the next change tries again. Foundry only
 * shows a notice when a batch fails, so `presetApplied` is read back. On
 * its own, a room changes only the fields still as its last preset left
 * them: what the GM changed by hand stays.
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
  const { presets } = regionPresets(region);
  const preset = state ? presets[state] : undefined;
  if (!state || !preset) return undefined;
  const applied = regionApplied(region);
  if (!shown && state === applied) return undefined;
  // Shown on request, everything changes; on its own, hand changes stay.
  const previous = shown || !applied ? undefined : presets[applied];
  return { region, state, plan: planApply(preset, placed(), previous) };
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

/** Rooms whose errors were reported, by region uuid, until they work. */
export type Reported = Set<string>;

function reportOnce(
  region: PresetRegion,
  error: unknown,
  env: PresetEnv,
  reported: Reported,
): void {
  if (reported.has(region.uuid)) return;
  reported.add(region.uuid);
  env.onError(error);
}

function sceneChanges(
  scene: PresetScene,
  env: PresetEnv,
  reported: Reported,
): readonly RoomChange[] {
  let placed: readonly Placed[] | undefined;
  const lazy = (): readonly Placed[] =>
    (placed ??= placedOn(scene, playerTest(env.port)));
  return scene.regions.contents.flatMap((region) => {
    try {
      const change = roomChange(region, env.port, lazy);
      if (!change) reported.delete(region.uuid);
      return change ? [change] : [];
    } catch (error: unknown) {
      // One broken room doesn't keep the others from changing.
      reportOnce(region, error, env, reported);
      return [];
    }
  });
}

/** Sends a scene's changes; how many of its rooms took their state. */
async function sendScene(
  scene: PresetScene,
  changes: readonly RoomChange[],
  env: PresetEnv,
  reported: Reported,
): Promise<number> {
  await env.modifyBatch(sceneOperations(scene, changes));
  const taken = changes.filter((c) => regionApplied(c.region) === c.state);
  for (const c of changes) {
    if (taken.includes(c)) reported.delete(c.region.uuid);
    else
      reportOnce(
        c.region,
        new Error(
          `Room presets: ${c.region.uuid} didn't take the look of ${c.state}; Foundry refused the change`,
        ),
        env,
        reported,
      );
  }
  return taken.length;
}

/**
 * Gives every linked room whose state changed its preset, a batch per
 * scene; how many rooms changed. `reported` keeps each failing room's
 * error from being reported on every run.
 */
export async function applyPresets(
  env: PresetEnv,
  reported: Reported = new Set(),
): Promise<number> {
  let changed = 0;
  for (const scene of env.scenes()) {
    const changes = sceneChanges(scene, env, reported);
    if (changes.length > 0)
      changed += await sendScene(scene, changes, env, reported);
  }
  return changed;
}

/** Shows one state's preset in one room now, whatever the room is doing. */
export async function showPreset(
  region: PresetRegion,
  scene: PresetScene,
  state: PresetState,
  env: PresetEnv,
): Promise<void> {
  const change = roomChange(
    region,
    env.port,
    () => placedOn(scene, playerTest(env.port)),
    state,
  );
  if (!change) return;
  await env.modifyBatch(sceneOperations(scene, [change]));
  if (regionApplied(region) !== state)
    throw new Error(
      `Room presets: ${region.uuid} didn't take the look of ${state}; Foundry refused the change`,
    );
}
