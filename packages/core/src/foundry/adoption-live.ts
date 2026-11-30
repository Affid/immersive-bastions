import type { ApplicationBase } from "./console-window.ts";
import type { AdoptionWindow, AdoptionWindowDeps } from "./adoption-window.ts";
import { createGmWindowUi } from "./gm-window-ui.ts";
import { liveConsoleUi } from "./live-env.ts";
import { registerWindowMenu, type MenuRegistry } from "./settings-menu.ts";
import type { StartEnv } from "./start.ts";

/**
 * The adoption wizard over the running Foundry (docs/PLAN.md 8.10): its
 * opener and its button in the module's settings, set up at `init`. The
 * window comes from the `adoption` chunk, which only GMs' clients load.
 */
export type MakeAdoptionWindow = (
  base: ApplicationBase,
  deps: AdoptionWindowDeps,
) => AdoptionWindow;

interface AdoptionGlobals {
  game: { settings: MenuRegistry };
}

/** Sets up the wizard; returns its opener, false where it can't open. */
export function liveAdoption(
  env: Pick<
    StartEnv,
    "port" | "isGM" | "onError" | "messages" | "askGm" | "canUserManage"
  >,
  failed: (error: unknown) => void,
  load: () => Promise<MakeAdoptionWindow>,
): () => boolean {
  const g = globalThis as unknown as AdoptionGlobals;
  const { applicationBase } = liveConsoleUi();
  const ui = createGmWindowUi({
    applicationBase,
    isGM: env.isGM,
    deps: {
      port: env.port,
      messages: env.messages,
      canUserManage: env.canUserManage,
      askGm: env.askGm,
      onError: env.onError,
    },
    load,
    failed,
  });
  registerWindowMenu(g.game.settings, applicationBase(), {
    key: "adoptionMenu",
    icon: "fa-solid fa-clipboard-list",
    open: ui.open,
  });
  return ui.open;
}
