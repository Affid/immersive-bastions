import { PLACEABLE_TYPES } from "../domain/room-geometry.ts";
import type { HookBus } from "./completions.ts";
import type { ApplicationBase } from "./console-window.ts";
import { lazyUse } from "./lazy-load.ts";
import type { PresetRegion, PresetScene } from "./preset-docs.ts";
import type { PresetsWindowDeps, PresetsWindows } from "./presets-window.ts";

/**
 * Opens the room presets windows (docs/PLAN.md 8.8) for GMs,
 * from the region's field, the api and the Bastion window, and keeps them
 * current as rooms and placeables change.
 */

/** Makes the presets windows, once their chunk has loaded. */
export type MakePresetsWindows = (
  base: ApplicationBase,
  deps: PresetsWindowDeps,
) => PresetsWindows;

export interface PresetsUiEnv {
  readonly hooks: HookBus;
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly isGM: () => boolean;
  readonly deps: PresetsWindowDeps;
  /** Loads the windows' maker from its chunk, on the first open. */
  readonly load: () => Promise<MakePresetsWindows>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed: (error: unknown) => void;
}

export interface PresetsUi {
  /** Opens a room's presets for a GM; false otherwise. */
  open(regionUuid: string): boolean;
  /** Redraws open windows as documents change; called once at `ready`. */
  install(): void;
}

interface FoundRegion extends PresetRegion {
  readonly documentName?: string;
  readonly parent?: PresetScene | null;
}

/** Changes that alter what a presets window shows. */
const REFRESH_HOOKS: readonly string[] = [
  "updateRegion",
  "updateItem",
  "updateActor",
  "updateSetting",
  ...PLACEABLE_TYPES.flatMap((type) => [`create${type}`, `delete${type}`]),
];

interface Room {
  readonly region: PresetRegion;
  readonly scene: PresetScene;
}

/** The room behind a uuid: a region on a scene. */
function roomOf(deps: PresetsWindowDeps, uuid: string): Room | undefined {
  const found = deps.env.port.fromUuidSync(uuid) as FoundRegion | undefined;
  if (found?.documentName !== "Region" || !found.parent) return undefined;
  return { region: found, scene: found.parent };
}

export function createPresetsUi(env: PresetsUiEnv): PresetsUi {
  let windows: PresetsWindows | undefined;
  const use = lazyUse(env.load, env.failed, env.deps.env.onError);
  return {
    open: (uuid) => {
      const base = env.applicationBase();
      if (!env.isGM() || !base || !roomOf(env.deps, uuid)) return false;
      // Asked for now; the window opens once its chunk is there.
      use((make) => {
        const room = roomOf(env.deps, uuid);
        if (!env.isGM() || !room) return;
        windows ??= make(base, env.deps);
        windows.open(room.region, room.scene);
      });
      return true;
    },
    install: () => {
      for (const hook of REFRESH_HOOKS)
        env.hooks.on(hook, () => windows?.refresh());
      env.hooks.on("deleteRegion", (region: { uuid?: string }) => {
        if (region.uuid) windows?.close(region.uuid);
      });
      env.hooks.on("deleteScene", (scene: { id?: string }) => {
        if (scene.id) windows?.closeScene(scene.id);
      });
    },
  };
}
