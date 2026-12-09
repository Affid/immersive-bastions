import { MODULE_ID } from "../constants.ts";
import type { Coins, Denomination } from "../domain/money.ts";
import { goldText } from "./html.ts";

/**
 * Coins in words, for the Bastion window and the sheet's Bastion tab:
 * apart from the Deposit form, so the sheet can show the purse without it.
 */

type Localize = (key: string) => string;

const DENOMINATIONS: readonly Denomination[] = ["pp", "gp", "ep", "sp", "cp"];

export const coinLabel = (d: Denomination, l: Localize): string =>
  l(`${MODULE_ID}.coins.${d}`);

/** "1 pp, 30 gp": the coins there are, largest first; "0 gp" for none. */
export function formatCoins(coins: Coins, l: Localize): string {
  const parts = DENOMINATIONS.filter((d) => coins[d] > 0).map(
    (d) => `${goldText(coins[d])} ${coinLabel(d, l)}`,
  );
  return parts.length > 0 ? parts.join(", ") : `0 ${coinLabel("gp", l)}`;
}
