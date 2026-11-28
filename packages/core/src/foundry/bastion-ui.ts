import { isBastionTab } from "./bastion-tab-names.ts";
import type { BastionWindowBase, BastionWindows } from "./bastion-window.ts";
import type { HookBus } from "./completions.ts";
import { REFRESH_HOOKS } from "./console.ts";
import type { ApplicationBase } from "./console-window.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Opens the Bastion windows (docs/PLAN.md 8.9) for a
 * character's owners and the GM, from dnd5e's Bastion tab, the Turn
 * Console and the api, and keeps them current.
 */

export interface BastionUiDeps extends BastionWindowBase {
  readonly canManage: (character: ActorDocument) => boolean;
}

export interface BastionUiEnv<D extends BastionUiDeps> {
  readonly hooks: HookBus;
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly deps: D;
  /** Makes the windows, with their tabs, once Foundry's class is there. */
  readonly windows: (base: ApplicationBase, deps: D) => BastionWindows;
}

export interface BastionUi {
  /** Opens the character's window, on a tab if one is named; false if refused. */
  open(characterUuid: string, tab?: string): boolean;
  /** Redraws open windows as documents change; called once at `ready`. */
  install(): void;
}

/** A world actor's uuid: compendium entries have no window. */
const WORLD_ACTOR = /^Actor\.[A-Za-z0-9]+$/;

export function createBastionUi<D extends BastionUiDeps>(
  env: BastionUiEnv<D>,
): BastionUi {
  let windows: BastionWindows | undefined;
  return {
    open: (uuid, tab) => {
      if (!WORLD_ACTOR.test(uuid)) return false;
      const found = env.deps.port.fromUuidSync(uuid) as
        { type?: unknown } | undefined;
      const base = env.applicationBase();
      if (found?.type !== "character" || !base) return false;
      const character = found as ActorDocument;
      if (!env.deps.canManage(character)) return false;
      windows ??= env.windows(base, env.deps);
      windows.open(character, isBastionTab(tab) ? tab : undefined);
      return true;
    },
    install: () => {
      for (const hook of REFRESH_HOOKS)
        env.hooks.on(hook, () => windows?.refresh());
    },
  };
}
