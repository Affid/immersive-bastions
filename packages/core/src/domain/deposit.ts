import { EMPTY_COINS, type Coins, type Denomination } from "./money.ts";

/**
 * Moving coins from a character into their bastion's purse. The counts
 * come from a form, so they're checked here before anything moves.
 */
const DENOMINATIONS: readonly Denomination[] = ["pp", "gp", "ep", "sp", "cp"];

export type DepositRefusal = "empty" | "invalid" | "too-much";

export type DepositPlan =
  | {
      readonly kind: "ok";
      readonly amount: Coins;
      /** The character's coins after the deposit. */
      readonly held: Coins;
      /** The purse after the deposit. */
      readonly purse: Coins;
    }
  | { readonly kind: "refused"; readonly reason: DepositRefusal };

export interface Wallets {
  readonly held: Coins;
  readonly purse: Coins;
}

export type DepositRequest = Readonly<Partial<Record<Denomination, unknown>>>;

/** The longest count text a form may send. */
const MAX_COUNT_TEXT = 12;

/** A request's counts by denomination, numbers or short text; else undefined. */
export function readCoinRequest(raw: unknown): DepositRequest | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return undefined;
  const entries = Object.entries(raw);
  const fine = entries.every(
    ([key, value]) =>
      DENOMINATIONS.some((d) => d === key) &&
      (typeof value === "number" ||
        (typeof value === "string" && value.length <= MAX_COUNT_TEXT)),
  );
  return fine ? Object.fromEntries(entries) : undefined;
}

/** A whole number of zero or more; blank means zero. */
function countOf(value: unknown): number | undefined {
  if (value === undefined || value === null) return 0;
  if (typeof value === "string" && value.trim() === "") return 0;
  const count = typeof value === "string" ? Number(value) : value;
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0
    ? count
    : undefined;
}

function readAmount(request: DepositRequest): Coins | undefined {
  let amount: Coins = EMPTY_COINS;
  for (const d of DENOMINATIONS) {
    const count = countOf(request[d]);
    if (count === undefined) return undefined;
    amount = { ...amount, [d]: count };
  }
  return amount;
}

/** Coins added to (1) or taken from (-1) others, denomination by denomination. */
export function combine(a: Coins, b: Coins, sign: 1 | -1): Coins {
  return DENOMINATIONS.reduce<Coins>(
    (sum, d) => ({ ...sum, [d]: a[d] + sign * b[d] }),
    EMPTY_COINS,
  );
}

const refused = (reason: DepositRefusal): DepositPlan => ({
  kind: "refused",
  reason,
});

/** The character's coins and the purse after depositing `request`. */
export function planDeposit(
  wallets: Wallets,
  request: DepositRequest,
): DepositPlan {
  const amount = readAmount(request);
  if (!amount) return refused("invalid");
  if (DENOMINATIONS.every((d) => amount[d] === 0)) return refused("empty");
  if (DENOMINATIONS.some((d) => amount[d] > wallets.held[d]))
    return refused("too-much");
  return {
    kind: "ok",
    amount,
    held: combine(wallets.held, amount, -1),
    purse: combine(wallets.purse, amount, 1),
  };
}
