import { tabNamed } from "./bastion-tab-names.ts";
import type { BastionWindowBase, BastionWindows } from "./bastion-window.ts";
import type { HookBus } from "./completions.ts";
import { REFRESH_HOOKS } from "./console.ts";
import type { ApplicationBase } from "./console-window.ts";
import { focused } from "./focused.ts";
import { lazyUse } from "./lazy-load.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Opens the Bastion windows (docs/PLAN.md 8.9) for a
 * character's owners and the GM, from dnd5e's Bastion tab, the Turn
 * Console and the api, and keeps them current.
 */

export interface BastionUiDeps extends BastionWindowBase {
  readonly canManage: (character: ActorDocument) => boolean;
}

/** Makes the windows, with their tabs, once Foundry's class is there. */
export type MakeBastionWindows<D> = (
  base: ApplicationBase,
  deps: D,
) => BastionWindows;

export interface BastionUiEnv<D extends BastionUiDeps> {
  readonly hooks: HookBus;
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly deps: D;
  /** Loads the windows' maker from its chunk, on the first open. */
  readonly load: () => Promise<MakeBastionWindows<D>>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed: (error: unknown) => void;
}

export interface BastionUi {
  /**
   * Opens the character's window, on a tab if one is named and at a
   * facility if one is; false if refused.
   */
  open(characterUuid: string, tab?: string, facilityId?: string): boolean;
  /** Redraws open windows as documents change; called once at `ready`. */
  install(): void;
}

/** A world actor's uuid: compendium entries have no window. */
const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]+$/;

/** The character behind a uuid, if this user may open its window. */
function manageable(
  deps: BastionUiDeps,
  uuid: string,
): ActorDocument | undefined {
  if (!WORLD_ACTOR.test(uuid)) return undefined;
  const found = deps.port.fromUuidSync(uuid) as { type?: unknown } | undefined;
  if (found?.type !== "character") return undefined;
  const character = found as ActorDocument;
  return deps.canManage(character) ? character : undefined;
}

export function createBastionUi<D extends BastionUiDeps>(
  env: BastionUiEnv<D>,
): BastionUi {
  let windows: BastionWindows | undefined;
  const use = lazyUse(env.load, env.failed, env.deps.onError);
  return {
    open: (uuid, tab, facilityId) => {
      const base = env.applicationBase();
      if (!base || !manageable(env.deps, uuid)) return false;
      // Asked for now; the window opens once its chunk is there.
      const opener = focused();
      use((make) => {
        const character = manageable(env.deps, uuid);
        if (!character) return;
        windows ??= make(base, env.deps);
        windows.open(character, tabNamed(tab), opener, facilityId);
      });
      return true;
    },
    install: () => {
      for (const hook of REFRESH_HOOKS)
        env.hooks.on(hook, () => windows?.refresh());
    },
  };
}
