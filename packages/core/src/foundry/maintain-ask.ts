import { MODULE_ID } from "../constants.ts";

/**
 * Whether to go on with Maintain (docs/PLAN-PLAY-FIXES.md 6), from the
 * Bastion window or the sheet's tab: at once while owners may change
 * orders, since it can be taken back; otherwise once the owner agrees,
 * since its Bastion Event is rolled at once. It imports nothing of the
 * entry's: the sheet's chunk reaching the entry made the bundler split it.
 */
export type Confirm = (title: string, text: string) => Promise<boolean>;

export async function maintainConfirmed(
  changeOrders: boolean,
  localize: (key: string) => string,
  confirm: Confirm,
): Promise<boolean> {
  if (changeOrders) return true;
  const l = (key: string) => localize(`${MODULE_ID}.turns.maintain.${key}`);
  return confirm(l("ask"), l("asked"));
}
