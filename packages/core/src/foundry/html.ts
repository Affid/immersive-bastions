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
        `<button type="button" data-ib-action="${b.action}"><i class="fa-solid ${b.icon}" inert></i> <span>${escapeHtml(b.label)}</span></button>`,
    )
    .join("");
  return `<div class="card-buttons immersive-bastions-buttons">${items}</div>`;
}
