import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";

export const CONSOLE_BUTTON_ID = `${MODULE_ID}-console-button`;

/** dnd5e's turn button, and the scene controls it sits under. */
const TURN_BUTTON_ID = "bastion-turn";
const CONTROLS_ID = "scene-controls";

interface ButtonElement {
  type: string;
  id: string;
  className: string;
  innerHTML: string;
  setAttribute(name: string, value: string): void;
  addEventListener(event: string, fn: () => void): void;
  after(node: ButtonElement): void;
  remove(): void;
}

/** The page, as far as the button touches it. */
export interface ButtonDocument {
  getElementById(id: string): ButtonElement | null;
  createElement(tag: "button"): ButtonElement;
}

export interface ButtonDeps {
  /** Bastions are on and this user is a GM. */
  readonly enabled: () => boolean;
  readonly label: string;
  readonly open: () => void;
}

// dnd5e's own turn button, slimmer, with no stylesheet: its -8px bottom
// margin pulls this one up, so the top margin leaves a 4px gap.
const STYLE = [
  "pointer-events: all",
  "margin: 12px 0 -8px",
  "display: flex",
  "align-items: center",
  "justify-content: center",
  "gap: 0.5em",
  "height: 32px",
  "width: var(--players-width, 200px)",
  "color: var(--color-text-light-highlight)",
  "background: rgba(0, 0, 0, 0.8)",
  "border: 1px solid var(--color-border-dark)",
  "cursor: var(--cursor-pointer)",
].join("; ");

/**
 * The GM's button for the Turn Console, right under dnd5e's turn button,
 * or in its place when dnd5e's is switched off. Placed again from
 * scratch on each call, so it follows dnd5e's button.
 */
export function placeConsoleButton(
  doc: ButtonDocument | undefined,
  deps: ButtonDeps,
): void {
  if (!doc) return;
  doc.getElementById(CONSOLE_BUTTON_ID)?.remove();
  if (!deps.enabled()) return;
  const anchor =
    doc.getElementById(TURN_BUTTON_ID) ?? doc.getElementById(CONTROLS_ID);
  if (!anchor) return;
  const button = doc.createElement("button");
  button.type = "button";
  button.id = CONSOLE_BUTTON_ID;
  button.className = "faded-ui";
  button.setAttribute("style", STYLE);
  button.innerHTML = `<i class="fa-solid fa-table-list" inert></i> <span>${escapeHtml(deps.label)}</span>`;
  button.addEventListener("click", deps.open);
  anchor.after(button);
}
