import type { HookBus } from "./completions.ts";
import { isFacility, type ItemDocument } from "./types.ts";

/**
 * A facility added to a character with an order and its days already set
 * and none of it done, as some books' items come (a Kundarak Vault at 0
 * of 7): nobody issued it, so it is created idle (docs/PLAN.md 13, item
 * 294). Runs on the creating client, before the item is saved, so no GM
 * is needed and no second update follows. Items already on a character
 * never pass here: adoption keeps its own path.
 */

interface PendingItem extends ItemDocument {
  updateSource(changes: object): unknown;
}

/** Whether a new item is a character's facility with a ready-made order. */
export function readyMade(item: ItemDocument): boolean {
  if (!isFacility(item) || item.parent?.type !== "character") return false;
  const { value, max, order } = item.system.progress;
  return order !== "" && value === 0 && typeof max === "number" && max > 0;
}

export function installReadyMadeClear(hooks: HookBus): void {
  hooks.on("preCreateItem", (item: PendingItem) => {
    if (readyMade(item))
      item.updateSource({
        "system.progress.max": null,
        "system.progress.order": "",
      });
  });
}
