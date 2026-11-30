import { MODULE_ID } from "../constants.ts";
import {
  isRemembered,
  readCraftAllowed,
  remember,
} from "../domain/craft-allowed.ts";
import type { WritableSettings } from "./gm-state.ts";
import { CRAFT_ALLOWED_SETTING } from "./settings.ts";

/**
 * A GM's Accept on an item no tool list knows remembers it for rooms of
 * that type (M6 part 4, choice 2). It stays beside Accept in the entry:
 * loading the GM's chunk for these few lines would cost more than they
 * weigh. Writes go one at a time, so two quick Accepts each keep their
 * item; a full setting keeps nothing new and the GM is told.
 */
export function craftRememberer(
  store: WritableSettings,
  onFull: () => void,
): (key: string, subtype: string) => Promise<void> {
  let queue: Promise<void> = Promise.resolve();
  const write = async (key: string, subtype: string): Promise<void> => {
    const current = readCraftAllowed(
      store.get(MODULE_ID, CRAFT_ALLOWED_SETTING),
    );
    const next = remember(current, key, subtype);
    if (!isRemembered(next, key, subtype)) {
      onFull();
      return;
    }
    if (next !== current)
      await store.set(MODULE_ID, CRAFT_ALLOWED_SETTING, next);
  };
  return (key, subtype) => {
    const done = queue.then(() => write(key, subtype));
    queue = done.catch(() => undefined);
    return done;
  };
}
