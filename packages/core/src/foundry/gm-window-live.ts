import type { ApplicationBase } from "./console-window.ts";
import { createGmWindowUi } from "./gm-window-ui.ts";
import { liveConsoleUi } from "./live-env.ts";
import {
  registerWindowMenu,
  type MenuRegistry,
  type WindowMenu,
} from "./settings-menu.ts";

/**
 * One of the GM's windows over the running Foundry (charm items, the
 * adoption wizard, facility items): loaded from its chunk on the first
 * open, with a button in the module's settings. Returns its opener.
 */
export function liveGmWindow<D extends { onError(error: unknown): void }>(
  isGM: () => boolean,
  deps: D,
  load: () => Promise<(base: ApplicationBase, deps: D) => { open(): void }>,
  failed: (error: unknown) => void,
  menu: Omit<WindowMenu, "open">,
): () => boolean {
  const { applicationBase } = liveConsoleUi();
  const ui = createGmWindowUi({ applicationBase, isGM, deps, load, failed });
  const g = globalThis as unknown as { game: { settings: MenuRegistry } };
  registerWindowMenu(g.game.settings, applicationBase(), {
    ...menu,
    open: ui.open,
  });
  return ui.open;
}
