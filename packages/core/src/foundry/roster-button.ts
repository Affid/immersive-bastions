import { escapeHtml } from "./html.ts";

interface ElementLike {
  hidden?: boolean;
  insertAdjacentHTML(where: "afterend" | "beforeend", html: string): void;
  remove?(): void;
  addEventListener?(event: string, fn: () => void): void;
}

interface TabLike {
  querySelector(selector: string): ElementLike | null;
}

/**
 * The Bastion tab's Staff button. It takes the place of dnd5e's combined
 * defender list, whose delete button can remove the wrong defender when
 * more than one room holds defenders; the roster removes the exact one.
 */
export function placeRosterButton(
  tab: TabLike,
  label: string,
  open: () => void,
): void {
  tab.querySelector(".immersive-bastions-staff")?.remove?.();
  const html = `<section class="immersive-bastions-staff" style="margin: 0.5em 0"><button type="button" data-ib-roster><i class="fa-solid fa-users" inert></i> ${escapeHtml(label)}</button></section>`;
  const native = tab.querySelector("section.roster");
  if (native) {
    native.hidden = true;
    native.insertAdjacentHTML("afterend", html);
  } else
    tab.querySelector("section.contents")?.insertAdjacentHTML("afterend", html);
  tab.querySelector("[data-ib-roster]")?.addEventListener?.("click", open);
}
