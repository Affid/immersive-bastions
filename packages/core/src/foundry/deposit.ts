import {
  combine,
  planDeposit,
  type DepositRefusal,
  type DepositRequest,
} from "../domain/deposit.ts";
import { EMPTY_COINS, type Coins } from "../domain/money.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { ownCoinsAllowed } from "./payments.ts";
import type { TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

export type DepositOutcome =
  "deposited" | "forbidden" | "no-bastion" | "away" | "busy" | DepositRefusal;

export type DepositDeps = Pick<
  TurnDeps,
  "port" | "settings" | "isGM" | "canManage"
>;

/** Characters whose deposit is moving on this client. */
const depositing = new Set<string>();

const coinsOf = (actor: ActorDocument): Coins => ({
  ...EMPTY_COINS,
  ...actor.system.currency,
});

/**
 * An owner who is away can't deposit while costs come from the purse
 * only: their coins aren't at the bastion. The GM can always move coins.
 */
export function depositBlocked(
  bastion: ActorDocument,
  deps: Pick<DepositDeps, "settings" | "isGM">,
): boolean {
  return (
    !deps.isGM() && !ownCoinsAllowed(bastion, deps.settings().awayPaysFromPurse)
  );
}

/**
 * The coins leave the character first, then reach the purse; if the
 * purse can't be updated, the character's coins are put back.
 */
async function move(
  character: ActorDocument,
  bastion: ActorDocument,
  request: DepositRequest,
): Promise<DepositOutcome> {
  const plan = planDeposit(
    { held: coinsOf(character), purse: coinsOf(bastion) },
    request,
  );
  if (plan.kind === "refused") return plan.reason;
  await character.update({ "system.currency": plan.held });
  try {
    // Read again: a payment may have changed the purse meanwhile.
    const purse = combine(coinsOf(bastion), plan.amount, 1);
    await bastion.update({ "system.currency": purse });
  } catch (error: unknown) {
    // Back on top of what the character holds now, not the old count.
    const held = combine(coinsOf(character), plan.amount, 1);
    await character.update({ "system.currency": held });
    throw error;
  }
  return "deposited";
}

/** Moves coins from the character into their bastion's purse. */
export async function deposit(
  character: ActorDocument,
  request: DepositRequest,
  deps: DepositDeps,
): Promise<DepositOutcome> {
  if (!deps.canManage(character)) return "forbidden";
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return "no-bastion";
  if (depositBlocked(bastion, deps)) return "away";
  if (depositing.has(character.uuid)) return "busy";
  depositing.add(character.uuid);
  try {
    return await move(character, bastion, request);
  } finally {
    depositing.delete(character.uuid);
  }
}
