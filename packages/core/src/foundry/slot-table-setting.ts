import { MODULE_ID } from "../constants.ts";
import {
  readSlotTable,
  RULES_SLOT_TABLE,
  type SlotTable,
} from "../domain/slot-table.ts";
import type { SettingsStore } from "./settings.ts";

/**
 * The GM's slot table (docs/PLAN.md 8.4), stored as `{ table }` in the
 * `slotTable` world setting. The default `{}` ("Reset to the rules"), or
 * a table that doesn't read, means the rules' table. Only the GM's
 * chunks read it, so the table's rules stay out of the entry.
 */
export function readSlotTableSetting(store: SettingsStore): SlotTable {
  const stored = store.get(MODULE_ID, "slotTable");
  const table =
    typeof stored === "object" &&
    stored !== null &&
    Object.hasOwn(stored, "table")
      ? (stored as { readonly table: unknown }).table
      : undefined;
  return readSlotTable(table) ?? RULES_SLOT_TABLE;
}
