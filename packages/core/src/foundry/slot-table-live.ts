import type { WritableSettings } from "./gm-state.ts";
import { liveConfirm, liveConsoleUi } from "./live-env.ts";
import { registerSlotTableMenu, type MenuRegistry } from "./slot-table-menu.ts";
import {
  createSlotTableUi,
  type MakeSlotTableWindow,
} from "./slot-table-ui.ts";
import type { StartEnv } from "./start.ts";

/**
 * The slot table over the running Foundry and dnd5e: its opener and its
 * button in the module's settings, set up at `init`. The window's chunk
 * comes in from `index.ts`, the only file that may `import()` it.
 */

interface SlotTableGlobals {
  game: { settings: WritableSettings & MenuRegistry };
  CONFIG?: {
    DND5E?: {
      facilities?: { types?: { special?: { subtypes?: unknown } } };
    };
  };
}

/** Sets up the slot table; returns its opener. */
export function liveSlotTable(
  env: Pick<StartEnv, "port" | "isGM" | "onError">,
  failed: (error: unknown) => void,
  load: () => Promise<MakeSlotTableWindow>,
): () => boolean {
  const g = globalThis as unknown as SlotTableGlobals;
  const { applicationBase } = liveConsoleUi();
  const ui = createSlotTableUi({
    applicationBase,
    isGM: env.isGM,
    deps: {
      port: env.port,
      settings: g.game.settings,
      subtypes: () => g.CONFIG?.DND5E?.facilities?.types?.special?.subtypes,
      confirm: liveConfirm,
      onError: env.onError,
    },
    load,
    failed,
  });
  registerSlotTableMenu(g.game.settings, applicationBase(), ui.open);
  return ui.open;
}
