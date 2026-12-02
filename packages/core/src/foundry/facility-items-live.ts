import type { ApplicationBase } from "./console-window.ts";
import type {
  FacilityItemsDeps,
  FacilityItemsWindow,
} from "./facility-items-window.ts";
import { liveGmWindow } from "./gm-window-live.ts";
import type { StartEnv } from "./start.ts";

/** Makes the facility maker's window, from its chunk (docs/PLAN.md 8.12). */
export type MakeFacilityItemsWindow = (
  base: ApplicationBase,
  deps: FacilityItemsDeps,
) => FacilityItemsWindow;

/** Its settings button's key; the console's checklist opens it too. */
export const FACILITY_ITEMS_MENU = "facilityItemsMenu";

/** Sets up the facility maker; returns its opener. */
export function liveFacilityItems(
  env: Pick<StartEnv, "port" | "isGM" | "onError">,
  failed: (error: unknown) => void,
  load: () => Promise<MakeFacilityItemsWindow>,
): () => boolean {
  return liveGmWindow(
    env.isGM,
    { port: env.port, onError: env.onError },
    load,
    failed,
    { key: FACILITY_ITEMS_MENU, icon: "fa-solid fa-hammer" },
  );
}
