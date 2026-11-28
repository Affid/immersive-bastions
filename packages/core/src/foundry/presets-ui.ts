import { PLACEABLE_TYPES } from "../domain/room-geometry.ts";
import type { HookBus } from "./completions.ts";
import type { ApplicationBase } from "./console-window.ts";
import type { PresetRegion, PresetScene } from "./preset-docs.ts";
import {
  createPresetsWindows,
  type PresetsWindowDeps,
  type PresetsWindows,
} from "./presets-window.ts";

/**
 * Opens the room presets windows (docs/PLAN-ROOM-PRESETS.md 4.6) for GMs,
 * from the region's field, the api and the Bastion window, and keeps them
 * current as rooms and placeables change.
 */

export interface PresetsUiEnv {
  readonly hooks: HookBus;
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly isGM: () => boolean;
  readonly deps: PresetsWindowDeps;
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

export function createPresetsUi(env: PresetsUiEnv): PresetsUi {
  let windows: PresetsWindows | undefined;
  return {
    open: (uuid) => {
      const found = env.deps.env.port.fromUuidSync(uuid) as
        FoundRegion | undefined;
      const base = env.applicationBase();
      if (!env.isGM() || !base || found?.documentName !== "Region")
        return false;
      if (!found.parent) return false;
      windows ??= createPresetsWindows(base, env.deps);
      windows.open(found, found.parent);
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
