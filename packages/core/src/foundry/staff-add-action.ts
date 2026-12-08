import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmStateStore } from "./gm-state.ts";

/** Hire or Add an NPC in a free place (docs/PLAN-PLAY-FIXES.md 11). */
export const STAFF_ADD_ACTION = "staffAdd";

export interface StaffAddEnv extends OwnedDeps {
  readonly services: LoadServices;
  /** Out of commission is the GM's to decide. */
  readonly gmState: GmStateStore;
}

/** Who asks is checked here; the GM's chunk does the rest, queued. */
export function staffAddAction(env: StaffAddEnv): GmAction {
  return (raw, caller) => {
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      env,
    );
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () => (await env.services()).staffAdd(owned, raw, caller, env),
    };
  };
}
