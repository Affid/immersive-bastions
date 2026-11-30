import type { AdoptApplyDeps, ApplyAdoption } from "./adoption-apply.ts";
import type { GmAction } from "./gm-handlers.ts";
import { refused } from "./gm-request.ts";

/**
 * The adoption wizard's Apply (docs/PLAN.md 8.10), on the active GM's
 * client: checked here for a GM and a character, then done by the
 * `adoption` chunk in that character's queue, which reads the rest.
 */
export { ADOPT_ACTION } from "./adopt-name.ts";

const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;

export function adoptAction(
  load: () => Promise<ApplyAdoption>,
  deps: AdoptApplyDeps,
): GmAction {
  return (raw, caller) => {
    if (!caller.isGM) return refused("forbidden");
    const uuid =
      typeof raw === "object" && raw !== null
        ? (raw as { characterUuid?: unknown }).characterUuid
        : undefined;
    if (typeof uuid !== "string" || !ACTOR_UUID.test(uuid))
      return refused("malformed");
    return { key: uuid, run: async () => (await load())(raw, deps) };
  };
}
