import { slotsAfterEnlarge, type SlotTable } from "../domain/slot-table.ts";
import type { FoundryPort } from "./port.ts";
import { staffFacility } from "./staff.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The slot table applied on enlarge (docs/PLAN.md 8.4), in the GM's
 * services chunk: dnd5e changes only a facility's size, so its slots
 * rise to the table's numbers for that size here.
 */

export interface SlotApplyDeps {
  readonly port: FoundryPort;
  readonly table: SlotTable;
  /** The auto-staffing setting. */
  readonly autoStaff: boolean;
}

/**
 * Raises the facility's hireling and defender slots to the table's
 * numbers for its size, in one update, never lowering them; nothing to
 * raise means no update. With auto-staffing on, new hireling slots get
 * hirelings; defenders still come from recruit orders.
 */
export async function applySlots(
  facility: FacilityItem,
  deps: SlotApplyDeps,
): Promise<void> {
  const { system } = facility;
  const raise = slotsAfterEnlarge(
    deps.table,
    system.type.subtype,
    system.size ?? "",
    {
      hirelings: system.hirelings?.max ?? null,
      defenders: system.defenders?.max ?? null,
    },
  );
  const update = {
    ...(raise.hirelings === undefined
      ? {}
      : { "system.hirelings.max": raise.hirelings }),
    ...(raise.defenders === undefined
      ? {}
      : { "system.defenders.max": raise.defenders }),
  };
  if (Object.keys(update).length === 0) return;
  await facility.update(update);
  const character = facility.parent;
  if (
    raise.hirelings !== undefined &&
    deps.autoStaff &&
    character?.type === "character"
  )
    await staffFacility(character, facility, deps.port);
}
