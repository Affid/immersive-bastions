import { MODULE_ID } from "../constants.ts";
import { readCraftAllowed, remember } from "../domain/craft-allowed.ts";
import type { WritableSettings } from "./gm-state.ts";
import { CRAFT_ALLOWED_SETTING } from "./settings.ts";

/**
 * A GM's Accept on an item no tool list knows remembers it for rooms of
 * that type (M6 part 4, choice 2). It stays beside Accept in the entry:
 * loading the GM's chunk for these few lines would cost more than they
 * weigh.
 */
export function craftRememberer(
  store: WritableSettings,
): (key: string, subtype: string) => Promise<void> {
  return async (key, subtype) => {
    const current = readCraftAllowed(
      store.get(MODULE_ID, CRAFT_ALLOWED_SETTING),
    );
    const next = remember(current, key, subtype);
    if (next !== current)
      await store.set(MODULE_ID, CRAFT_ALLOWED_SETTING, next);
  };
}
