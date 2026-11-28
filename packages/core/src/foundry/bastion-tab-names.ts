/**
 * The Bastion window's tabs by name. Apart from their markup
 * (`bastion-tabs.ts`), which loads with the window, so the opener can check
 * a tab's name without it.
 */

export const BASTION_TABS = ["overview", "rooms", "staff", "ledger"] as const;

export type BastionTab = (typeof BASTION_TABS)[number];

export function isBastionTab(value: unknown): value is BastionTab {
  return BASTION_TABS.some((t) => t === value);
}
