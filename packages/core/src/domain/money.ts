/**
 * Coin maths in copper pieces, so nothing is lost to floating point.
 * Denominations and values follow dnd5e's defaults (1 gp = 100 cp).
 */
export interface Coins {
  readonly pp: number;
  readonly gp: number;
  readonly ep: number;
  readonly sp: number;
  readonly cp: number;
}

export type Denomination = keyof Coins;

export const EMPTY_COINS: Coins = Object.freeze({
  pp: 0,
  gp: 0,
  ep: 0,
  sp: 0,
  cp: 0,
});

export const COPPER_PER_GOLD = 100;

const VALUE: Readonly<Record<Denomination, number>> = {
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1,
};

/** Largest first: the order coins are spent in. */
const SPEND_ORDER: readonly Denomination[] = ["pp", "gp", "ep", "sp", "cp"];

/** Change comes back in these only, largest first. */
const CHANGE_ORDER: readonly Denomination[] = ["gp", "sp", "cp"];

export function toCopper(coins: Coins): number {
  return SPEND_ORDER.reduce((sum, d) => sum + coins[d] * VALUE[d], 0);
}

function checkAmount(amountCopper: number): void {
  if (!Number.isInteger(amountCopper) || amountCopper < 0)
    throw new RangeError(
      `An amount must be a whole number of copper, not ${String(amountCopper)}`,
    );
}

function giveChange(coins: Coins, changeCopper: number): Coins {
  let left = changeCopper;
  let result = coins;
  for (const d of CHANGE_ORDER) {
    const count = Math.floor(left / VALUE[d]);
    result = { ...result, [d]: result[d] + count };
    left -= count * VALUE[d];
  }
  return result;
}

/** The coins with `copper` more, given as gold, silver and copper. */
export function creditCopper(coins: Coins, copper: number): Coins {
  checkAmount(copper);
  return giveChange(coins, copper);
}

/**
 * The purse after paying `amountCopper`: exact coins first, largest
 * first; then the smallest coin that covers the rest is broken and the
 * change comes back in gold, silver and copper. Coins it doesn't need
 * are left as they were.
 */
export function planDeduction(purse: Coins, amountCopper: number): Coins {
  checkAmount(amountCopper);
  if (toCopper(purse) < amountCopper) throw new Error("Not enough money");
  let remaining = amountCopper;
  let result: Coins = { ...purse };
  for (const d of SPEND_ORDER) {
    const take = Math.min(result[d], Math.floor(remaining / VALUE[d]));
    result = { ...result, [d]: result[d] - take };
    remaining -= take * VALUE[d];
  }
  if (remaining === 0) return result;
  // Every coin left is worth more than what remains (see the loop above).
  const broken = [...SPEND_ORDER].reverse().find((d) => result[d] > 0);
  if (broken === undefined) throw new Error("Not enough money");
  return giveChange(
    { ...result, [broken]: result[broken] - 1 },
    VALUE[broken] - remaining,
  );
}

export interface Purse {
  readonly id: string;
  readonly coins: Coins;
}

export interface PurseDeduction {
  readonly id: string;
  /** The purse's coins after paying. */
  readonly coins: Coins;
  readonly paidCopper: number;
}

/**
 * Pays `amountCopper` from the purses in order, each giving all it has
 * before the next is touched. Undefined when they fall short together.
 */
export function deductFromPurses(
  purses: readonly Purse[],
  amountCopper: number,
): readonly PurseDeduction[] | undefined {
  checkAmount(amountCopper);
  const total = purses.reduce((sum, p) => sum + toCopper(p.coins), 0);
  if (total < amountCopper) return undefined;
  const plan: PurseDeduction[] = [];
  let remaining = amountCopper;
  for (const purse of purses) {
    if (remaining === 0) break;
    const paid = Math.min(toCopper(purse.coins), remaining);
    if (paid === 0) continue;
    plan.push({
      id: purse.id,
      coins: planDeduction(purse.coins, paid),
      paidCopper: paid,
    });
    remaining -= paid;
  }
  return plan;
}
