import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { TakeCoinsDeps } from "./take-coins.ts";

/** Coins from the purse to the character (docs/PLAN-PLAY-FIXES.md 7). */
export const TAKE_COINS_ACTION = "takeCoins";

export interface TakeCoinsEnv extends OwnedDeps, TakeCoinsDeps {
  readonly services: LoadServices;
}

/** Who asks is checked here; the GM's chunk moves the coins. */
export function takeCoinsAction(env: TakeCoinsEnv): GmAction {
  return (raw, caller) => {
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      env,
    );
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () =>
        (await env.services()).takeCoins(owned, raw, caller, env),
    };
  };
}
