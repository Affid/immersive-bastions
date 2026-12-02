import type { HookBus } from "./completions.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import { readSettings, type SettingsStore } from "./settings.ts";
import { isFacility, type FacilityItem, type ItemDocument } from "./types.ts";

/**
 * Enlarging a facility (docs/PLAN.md 8.4): dnd5e writes only its size,
 * on the issuing user's client for a special facility and on the GM's
 * for a basic one. Every client sees `updateItem`; the active GM's then
 * applies the slot table from the GM's services chunk. Its own slot
 * update carries no size, so it doesn't run again.
 */

export interface SlotWatchDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly settings: SettingsStore;
  readonly services: LoadServices;
  readonly onError: (error: unknown) => void;
  /**
   * The character's queue: the hires after an enlarge run in it, so the
   * turn log's end waits for them (docs/PLAN-REVERT.md 3.2).
   */
  readonly serial?: Serializer;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** Whether an update's changes, as Foundry passes them, include a size. */
function sizeChanged(changes: unknown): boolean {
  if (!isRecord(changes) || !isRecord(changes.system)) return false;
  return changes.system.size !== undefined;
}

async function applyTable(
  facility: FacilityItem,
  deps: SlotWatchDeps,
): Promise<void> {
  const services = await deps.services();
  await services.applySlots(facility, {
    port: deps.port,
    settings: deps.settings,
    autoStaff: readSettings(deps.settings).autoStaff,
  });
}

/** Applies the slot table when a character's facility changes size. */
export function installSlotWatch(deps: SlotWatchDeps): void {
  deps.hooks.on("updateItem", (item: ItemDocument, changes: unknown) => {
    if (!deps.port.isActiveGM() || !sizeChanged(changes)) return;
    const character = item.parent;
    if (!isFacility(item) || character?.type !== "character") return;
    const apply = () => applyTable(item, deps);
    (deps.serial ? deps.serial(character.uuid, apply) : apply()).catch(
      deps.onError,
    );
  });
}
