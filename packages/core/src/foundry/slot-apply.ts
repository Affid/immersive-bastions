import { bookHirelings } from "../domain/book-numbers.ts";
import { roomKind } from "../domain/room-kind.ts";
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
  const kind = roomKind(facility);
  const size = system.size ?? "";
  const hirelings = system.hirelings?.max ?? null;
  const table = slotsAfterEnlarge(deps.table, kind, size, {
    hirelings,
    defenders: system.defenders?.max ?? null,
  });
  // A book room's own count (8.13), which no GM's table holds.
  const book = bookHirelings(kind, size);
  const raise =
    book !== undefined && book > (table.hirelings ?? hirelings ?? 0)
      ? { ...table, hirelings: book }
      : table;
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
