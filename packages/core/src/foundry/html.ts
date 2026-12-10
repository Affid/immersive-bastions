const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Text made safe to put inside HTML: names come from users. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/**
 * A name users chose, without the characters Foundry's enrichers read
 * (`[[/r 1d20]]`, `@UUID[...]{...}`, `@Embed[...]`), for a card's text.
 */
export const plainName = (name: string): string =>
  name.replace(/[[\]{}@]/g, "");

interface NumberGlobals {
  readonly dnd5e?: {
    readonly utils?: { readonly formatNumber?: (value: number) => string };
  };
}

/** A gold figure in the user's number format ("2,000"), by dnd5e's helper. */
export function goldText(gold: number): string {
  const format = (globalThis as NumberGlobals).dnd5e?.utils?.formatNumber;
  return typeof format === "function" ? format(gold) : String(gold);
}

/** The most slots drawn: the slot table's most, a Vast Barrack's 25. */
const MOST_SLOTS = 25;

/** Staff as filled and empty slots, one per place, the filled ones first. */
export function slotsHtml(count: number, max: number): string {
  return Array.from(
    { length: Math.min(Math.max(max, count), MOST_SLOTS) },
    (_v, i) => `<span class="ib-slot${i < count ? "" : " ib-empty"}"></span>`,
  ).join("");
}

export interface CardButton {
  readonly action:
    "pay" | "forfeit" | "waive" | "disband" | "accept" | "reset" | "adopt";
  readonly label: string;
  readonly icon: string;
}

/** The module's buttons, in dnd5e's card-button style. */
export function buttonsHtml(buttons: readonly CardButton[]): string {
  if (buttons.length === 0) return "";
  const items = buttons
    .map(
      (b) =>
        `<button type="button" class="ib-btn" data-ib-action="${b.action}"><i class="fa-solid ${b.icon}" inert></i> <span>${escapeHtml(b.label)}</span></button>`,
    )
    .join("");
  return `<div class="card-buttons immersive-bastions-buttons ib-row">${items}</div>`;
}
