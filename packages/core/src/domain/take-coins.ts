import { planDeposit, type DepositPlan, type Wallets } from "./deposit.ts";
import type { DepositRequest } from "./deposit.ts";

/**
 * Taking coins out of a bastion's purse to its character
 * (docs/PLAN-PLAY-FIXES.md 7): Deposit the other way round, so the same
 * counts are read and refused, and never more of a coin than the purse
 * holds. Apart from `deposit.ts`, so only the GM's chunk carries it.
 */
export function planTakeCoins(
  wallets: Wallets,
  request: DepositRequest,
): DepositPlan {
  const plan = planDeposit(
    { held: wallets.purse, purse: wallets.held },
    request,
  );
  return plan.kind === "ok"
    ? { ...plan, held: plan.purse, purse: plan.held }
    : plan;
}
