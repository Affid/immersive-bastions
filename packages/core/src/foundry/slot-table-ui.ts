import type { ApplicationBase } from "./console-window.ts";
import { createGmWindowUi, type GmWindowUi } from "./gm-window-ui.ts";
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
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly isGM: () => boolean;
  readonly deps: SlotTableWindowDeps;
  readonly load: () => Promise<MakeSlotTableWindow>;
  readonly failed: (error: unknown) => void;
}

export type SlotTableUi = GmWindowUi;

export function createSlotTableUi(env: SlotTableUiEnv): SlotTableUi {
  return createGmWindowUi(env);
}
