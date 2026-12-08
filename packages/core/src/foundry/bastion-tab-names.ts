/**
 * The Bastion window's tabs by name. Apart from their markup
 * (`bastion-tabs.ts`), which loads with the window, so the opener can check
 * a tab's name without it.
 */

export const BASTION_TABS = [
  "overview",
  "facilities",
  "storage",
  "plan",
  "staff",
  "ledger",
  "history",
  "guide",
] as const;

export type BastionTab = (typeof BASTION_TABS)[number];

export function isBastionTab(value: unknown): value is BastionTab {
  return BASTION_TABS.some((t) => t === value);
}

/** A tab by the name the api was given; "rooms" is the Facilities tab's old name. */
export function tabNamed(value: unknown): BastionTab | undefined {
  if (value === "rooms") return "facilities";
  return isBastionTab(value) ? value : undefined;
}
