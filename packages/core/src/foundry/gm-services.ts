import { circleDone, endVisits, passVisits } from "./circle.ts";
import { applySlots } from "./slot-apply.ts";
import type { FoundryPort } from "./port.ts";
import type { SettingsStore } from "./settings.ts";
import { readSlotTableSetting } from "./slot-table-setting.ts";
import type { FacilityItem } from "./types.ts";

/**
 * GM-only work (docs/PLAN.md 8.9): the root of a chunk only a GM's
 * client loads, through `gm-services-load.ts`, so none of it is in the
 * entry and players never fetch it.
 */
export const gmServices = Object.freeze({
  /** The stored slot table, applied to a facility that changed size. */
  applySlots: (
    facility: FacilityItem,
    deps: {
      readonly port: FoundryPort;
      readonly settings: SettingsStore;
      readonly autoStaff: boolean;
    },
  ): Promise<void> =>
    applySlots(facility, {
      port: deps.port,
      table: readSlotTableSetting(deps.settings),
      autoStaff: deps.autoStaff,
    }),
  /** A Teleportation Circle's recruit: the roll, a visit, its card. */
  circleDone,
  /** Visits lose an advance's days; those that end get a card. */
  passVisits,
  /** An attack ends every visit. */
  endVisits,
});

export type GmServices = typeof gmServices;
