import type {
  CharmItemsWindow,
  CharmItemsWindowDeps,
} from "./charm-items-window.ts";
import type { ApplicationBase } from "./console-window.ts";
import type { WritableSettings } from "./gm-state.ts";
import { liveGmWindow } from "./gm-window-live.ts";
import { liveConfirm } from "./live-env.ts";
import type { StartEnv } from "./start.ts";

/**
 * The charm items window over the running Foundry (docs/PLAN.md 8.6, M6
 * part 3): its opener and its button in the module's settings, set up at
 * `init`. The window's chunk comes in from `index.ts`, the only file that
 * may `import()` it.
 */
export type MakeCharmItemsWindow = (
  base: ApplicationBase,
  deps: CharmItemsWindowDeps,
) => CharmItemsWindow;

interface CharmItemsGlobals {
  game: { settings: WritableSettings };
}

/** Sets up the charm items window; returns its opener. */
export function liveCharmItems(
  env: Pick<StartEnv, "port" | "isGM" | "onError">,
  failed: (error: unknown) => void,
  load: () => Promise<MakeCharmItemsWindow>,
): () => boolean {
  const g = globalThis as unknown as CharmItemsGlobals;
  return liveGmWindow(
    env.isGM,
    {
      port: env.port,
      settings: g.game.settings,
      confirm: liveConfirm,
      onError: env.onError,
    },
    load,
    failed,
    { key: "charmItemsMenu", icon: "fa-solid fa-gem" },
  );
}
