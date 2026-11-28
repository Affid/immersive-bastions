import type { ApplicationBase } from "./console-window.ts";
import { lazyUse } from "./lazy-load.ts";
import type {
  SlotTableWindow,
  SlotTableWindowDeps,
} from "./slot-table-window.ts";

/**
 * Opens the GM's slot table window (docs/PLAN.md 8.4) from the module's
 * settings and the api. The window and the table's rules load on the
 * first open, from a chunk of their own.
 */

/** Makes the slot table window, once its chunk has loaded. */
export type MakeSlotTableWindow = (
  base: ApplicationBase,
  deps: SlotTableWindowDeps,
) => SlotTableWindow;

export interface SlotTableUiEnv {
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly isGM: () => boolean;
  readonly deps: SlotTableWindowDeps;
  /** Loads the window's maker from its chunk, on the first open. */
  readonly load: () => Promise<MakeSlotTableWindow>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed: (error: unknown) => void;
}

export interface SlotTableUi {
  /** Opens the slot table for a GM; false otherwise, and nothing loads. */
  readonly open: () => boolean;
}

export function createSlotTableUi(env: SlotTableUiEnv): SlotTableUi {
  let shown: SlotTableWindow | undefined;
  const use = lazyUse(env.load, env.failed, env.deps.onError);
  return {
    open: () => {
      const base = env.applicationBase();
      if (!env.isGM() || !base) return false;
      // Asked for now; the window opens once its chunk is there.
      use((make) => {
        if (!env.isGM()) return;
        shown ??= make(base, env.deps);
        shown.open();
      });
      return true;
    },
  };
}
