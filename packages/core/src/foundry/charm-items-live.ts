import type {
  CharmItemsWindow,
  CharmItemsWindowDeps,
} from "./charm-items-window.ts";
import type { ApplicationBase } from "./console-window.ts";
import type { WritableSettings } from "./gm-state.ts";
import { createGmWindowUi } from "./gm-window-ui.ts";
import { liveConfirm, liveConsoleUi } from "./live-env.ts";
import { registerWindowMenu, type MenuRegistry } from "./settings-menu.ts";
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
  game: { settings: WritableSettings & MenuRegistry };
}

/** Sets up the charm items window; returns its opener. */
export function liveCharmItems(
  env: Pick<StartEnv, "port" | "isGM" | "onError">,
  failed: (error: unknown) => void,
  load: () => Promise<MakeCharmItemsWindow>,
): () => boolean {
  const g = globalThis as unknown as CharmItemsGlobals;
  const { applicationBase } = liveConsoleUi();
  const ui = createGmWindowUi({
    applicationBase,
    isGM: env.isGM,
    deps: {
      port: env.port,
      settings: g.game.settings,
      confirm: liveConfirm,
      onError: env.onError,
    },
    load,
    failed,
  });
  registerWindowMenu(g.game.settings, applicationBase(), {
    key: "charmItemsMenu",
    icon: "fa-solid fa-gem",
    open: ui.open,
  });
  return ui.open;
}
