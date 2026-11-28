import type { HookBus } from "./completions.ts";
import { applyPresets } from "./preset-apply.ts";
import type { PresetEnv } from "./preset-capture.ts";
import type { PresetScene, SelectedPlaceable } from "./preset-docs.ts";
import { installTagGuard } from "./preset-tags.ts";
import { installPresetWatch, type PresetWatch } from "./preset-watch.ts";
import type { FoundryPort } from "./port.ts";

/**
 * Room presets put together (docs/PLAN-ROOM-PRESETS.md 4): the tag guard
 * on every client, and the active GM's watch that shows each room's
 * preset.
 */

/** What presets need of Foundry beyond the port. */
export interface PresetSource {
  readonly scenes: () => readonly PresetScene[];
  readonly modifyBatch: (operations: readonly object[]) => Promise<unknown>;
  readonly selected: () => readonly SelectedPlaceable[];
}

export function presetEnv(
  port: FoundryPort,
  source: PresetSource,
  onError: (error: unknown) => void,
): PresetEnv {
  return { port, ...source, onError };
}

export interface PresetDeps {
  readonly env: PresetEnv;
  readonly enabled: () => boolean;
}

export function installPresets(hooks: HookBus, deps: PresetDeps): PresetWatch {
  installTagGuard(hooks);
  const reported = new Set<string>();
  return installPresetWatch(hooks, {
    run: () => applyPresets(deps.env, reported),
    isActiveGM: () => deps.env.port.isActiveGM(),
    enabled: deps.enabled,
    onError: deps.env.onError,
  });
}
