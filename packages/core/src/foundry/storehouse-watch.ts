import type { HookBus } from "./completions.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ActorDocument, ItemDocument } from "./types.ts";

/**
 * The Storehouse's limits by level (docs/PLAN-PLAY-FIXES.md 4): on the
 * active GM's client, a character's Storehouses and Kundarak Vaults are
 * raised to its level's numbers when a facility is made and when its
 * class levels change (and at login, in `start.ts`). The work is in the
 * GM's chunk (`storehouse-limits.ts`).
 */
export interface StorehouseWatchDeps {
  readonly hooks: HookBus;
  readonly port: FoundryPort;
  readonly services: LoadServices;
  readonly onError: (error: unknown) => void;
  /** The character's queue, as for the slot table (`slot-watch.ts`). */
  readonly serial?: Serializer;
}

const levelsChanged = (changes: unknown): boolean =>
  (changes as { system?: { levels?: unknown } } | null)?.system?.levels !==
  undefined;

export function installStorehouseWatch(deps: StorehouseWatchDeps): void {
  const raise = (character: ActorDocument | null): void => {
    if (!deps.port.isActiveGM() || character?.type !== "character") return;
    const work = () =>
      deps.services().then((s) => s.raiseStorehouses(character));
    (deps.serial ? deps.serial(character.uuid, work) : work()).catch(
      deps.onError,
    );
  };
  deps.hooks.on("createItem", (item: ItemDocument) => {
    if (item.type === "facility" || item.type === "class") raise(item.parent);
  });
  deps.hooks.on("updateItem", (item: ItemDocument, changes: unknown) => {
    if (item.type === "class" && levelsChanged(changes)) raise(item.parent);
  });
  deps.hooks.on("deleteItem", (item: ItemDocument) => {
    if (item.type === "class") raise(item.parent);
  });
}
