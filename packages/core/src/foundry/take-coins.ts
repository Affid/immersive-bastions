import {
  combine,
  readCoinRequest,
  type DepositRequest,
} from "../domain/deposit.ts";
import { planTakeCoins } from "../domain/take-coins.ts";
import { EMPTY_COINS, type Coins } from "../domain/money.ts";
import { depositBlocked } from "./deposit.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Coins from the bastion's purse to its character, on the active GM's
 * client (docs/PLAN-PLAY-FIXES.md 7): the Storage tab's Take row. The
 * entry checked who asks; this reads the counts and the purse as they are
 * when the request runs, in the character's queue. An owner who is away
 * can't take, as they can't deposit; the GM can always move coins.
 */

export interface TakeCoinsDeps {
  readonly settings: () => ModuleSettings;
}

const coinsOf = (actor: ActorDocument): Coins => ({
  ...EMPTY_COINS,
  ...actor.system.currency,
});

/**
 * The coins leave the purse first, then reach the character; if the
 * character can't be updated, they go back into the purse.
 */
async function move(
  { character, bastion }: Owned,
  request: DepositRequest,
): Promise<string> {
  const plan = planTakeCoins(
    { held: coinsOf(character), purse: coinsOf(bastion) },
    request,
  );
  if (plan.kind === "refused") return plan.reason;
  await bastion.update({ "system.currency": plan.purse });
  try {
    // Read again: the character's own coins may have changed meanwhile.
    const held = combine(coinsOf(character), plan.amount, 1);
    await character.update({ "system.currency": held });
  } catch (error: unknown) {
    // Back on top of what the purse holds now, not the old count.
    const purse = combine(coinsOf(bastion), plan.amount, 1);
    await bastion.update({ "system.currency": purse });
    throw error;
  }
  return "taken";
}

/** Moves the counts asked for out of the purse to the character. */
export async function takeCoins(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: TakeCoinsDeps,
): Promise<GmAnswer> {
  const counts = (raw as { coins?: unknown } | null)?.coins;
  const request = readCoinRequest(counts);
  if (!request) return refused("malformed");
  const blocked = depositBlocked(owned.bastion, {
    settings: deps.settings,
    isGM: () => caller.isGM,
  });
  if (blocked) return { ok: true, value: "away" };
  return { ok: true, value: await move(owned, request) };
}
