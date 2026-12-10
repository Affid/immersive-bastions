import { MODULE_ID } from "../constants.ts";
import { escapeHtml } from "./html.ts";

/**
 * The banner over the canvas while a GM draws rooms (docs/PLAN-PLAY-FIXES.md
 * 8): "Draw: Smithy (3 of 4)" in a status line screen readers announce,
 * with Skip and Stop. It carries the module's shared classes, so its
 * buttons look like the windows'.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** The parts of a DOM element the banner uses. */
export interface BannerElement {
  className: string;
  innerHTML: string;
  setAttribute(name: string, value: string): void;
  querySelector(selector: string): BannerElement | null;
  addEventListener(
    type: "click",
    fn: (event: { readonly target: unknown }) => void,
  ): void;
  remove(): void;
  /** Puts a popover in the top layer, above every window. */
  showPopover?(): void;
}

/** Where the banner goes: the top of the canvas's interface. */
export interface BannerHost {
  readonly ownerDocument: { createElement(tag: "div"): BannerElement };
  prepend(element: BannerElement): void;
}

export interface BannerActions {
  skip(): void;
  stop(): void;
}

export interface Banner {
  /** Shows the status (HTML) and names Skip's facility for screen readers. */
  update(status: string, skipLabel: string): void;
  remove(): void;
}

const T = `${MODULE_ID}.draw`;
const STATUS = "[data-ib-draw-status]";
const SKIP = '[data-ib-draw="skip"]';

/** The facility being drawn, its place in the queue and the level. */
export function statusHtml(
  words: { readonly name: string; readonly at: string; readonly total: string },
  level: string,
  l: Localize,
): string {
  const count = l(`${T}.count`, { at: words.at, total: words.total });
  const where = level
    ? ` <span class="ib-muted">${escapeHtml(l(`${T}.level`, { level }))}</span>`
    : "";
  return `<strong>${escapeHtml(l(`${T}.banner`, { name: words.name }))}</strong> <span class="ib-muted">${escapeHtml(count)}</span>${where}`;
}

function button(action: string, text: string, label: string): string {
  return `<button type="button" class="ib-btn" data-ib-draw="${action}" aria-label="${escapeHtml(label)}">${escapeHtml(text)}</button>`;
}

interface Clicked {
  closest?(selector: string): { readonly dataset: { ibDraw?: string } } | null;
}

export function showBanner(
  host: BannerHost,
  l: Localize,
  actions: BannerActions,
): Banner {
  const banner = host.ownerDocument.createElement("div");
  banner.className = "dnd5e2 immersive-bastions-sheet ib-draw-banner";
  banner.setAttribute("role", "group");
  banner.setAttribute("aria-label", l(`${T}.label`));
  banner.setAttribute("popover", "manual");
  banner.innerHTML = [
    `<span role="status" data-ib-draw-status></span>`,
    button("skip", l(`${T}.skip`), l(`${T}.skip`)),
    button("stop", l(`${T}.stop`), l(`${T}.stopAll`)),
  ].join("");
  banner.addEventListener("click", (event) => {
    const target = event.target as Clicked | null;
    const action = target?.closest?.("[data-ib-draw]")?.dataset.ibDraw;
    if (action === "skip") actions.skip();
    else if (action === "stop") actions.stop();
  });
  host.prepend(banner);
  banner.showPopover?.();
  return {
    update: (status, skipLabel) => {
      const line = banner.querySelector(STATUS);
      if (line) line.innerHTML = status;
      banner.querySelector(SKIP)?.setAttribute("aria-label", skipLabel);
    },
    remove: () => {
      banner.remove();
    },
  };
}
