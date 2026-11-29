import { MODULE_ID } from "../constants.ts";
import { readCharmPicks, type CharmPicks } from "../domain/charm-items.ts";
import type { SettingsStore } from "./settings.ts";

/**
 * The GM's charm items (docs/PLAN.md 8.6, M6 part 3), stored as `{ items }`
 * in the hidden `charmItems` world setting; `{}` means the built-in items.
 */
export const CHARM_ITEMS_SETTING = "charmItems";

export function readCharmItemsSetting(store: SettingsStore): CharmPicks {
  return readCharmPicks(store.get(MODULE_ID, CHARM_ITEMS_SETTING));
}
