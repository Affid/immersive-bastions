import { MODULE_ID } from "../constants.ts";
import { isBastionTab, type BastionTab } from "./bastion-tab-names.ts";
import { escapeHtml } from "./html.ts";

/**
 * The Bastion window's tabs (docs/PLAN.md 8.9), marked up for
 * screen readers and keyboards, which Foundry's own tab template isn't:
 * buttons with `role="tab"` in a `role="tablist"`, `aria-selected` and
 * `aria-controls`, the active tab the only one in the Tab order, and the
 * arrow keys, Home and End moving between tabs. Every panel is drawn; the
 * others are hidden, so switching needs no redraw.
 */

const T = `${MODULE_ID}.bastion.tabs`;

/** The tab a key moves to, wrapping round; undefined for other keys. */
export function nextTab(
  tabs: readonly BastionTab[],
  current: BastionTab,
  key: string,
): BastionTab | undefined {
  const at = Math.max(0, tabs.indexOf(current));
  const step: Readonly<Record<string, number>> = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1,
  };
  if (key === "Home") return tabs[0];
  if (key === "End") return tabs.at(-1);
  const move = step[key];
  if (move === undefined) return undefined;
  return tabs[(at + move + tabs.length) % tabs.length];
}

/**
 * The tab list. With `autofocus`, the open tab takes the focus when
 * Foundry first shows the window.
 */
export function tabsHtml(
  tabs: readonly BastionTab[],
  active: BastionTab,
  idPrefix: string,
  l: (key: string) => string,
  autofocus = false,
): string {
  const buttons = tabs.map((tab) => {
    const on = tab === active;
    const focus = on && autofocus ? " autofocus" : "";
    return `<button type="button" role="tab" id="${idPrefix}-tab-${tab}" aria-controls="${idPrefix}-panel-${tab}" aria-selected="${String(on)}" tabindex="${on ? "0" : "-1"}" data-ib-tab="${tab}"${focus}>${escapeHtml(l(`${T}.${tab}`))}</button>`;
  });
  return `<nav class="ib-tabs" role="tablist" aria-label="${escapeHtml(l(`${T}.label`))}">${buttons.join("")}</nav>`;
}

/** A tab's panel, around its already built content. */
export function panelHtml(
  tab: BastionTab,
  active: BastionTab,
  idPrefix: string,
  inner: string,
): string {
  const hidden = tab === active ? "" : " hidden";
  return `<section role="tabpanel" id="${idPrefix}-panel-${tab}" aria-labelledby="${idPrefix}-tab-${tab}" data-ib-panel="${tab}" class="ib-panel"${hidden}>${inner}</section>`;
}

interface TabElement {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  tabIndex: number;
  setAttribute(name: string, value: string): void;
  focus(): void;
  addEventListener(
    event: string,
    fn: (event: { key?: string; preventDefault(): void }) => void,
  ): void;
}

interface PanelElement {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  hidden: boolean;
}

interface TabRoot {
  querySelectorAll(selector: string): Iterable<unknown>;
}

interface TabLink {
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(event: string, fn: () => void): void;
}

/**
 * Buttons that open another tab (`data-ib-show-tab`): its panel shown,
 * the focus on its tab, as the arrow keys leave it.
 */
export function wireTabLinks(
  root: TabRoot & { querySelector(selector: string): unknown },
  select: (tab: BastionTab) => void,
): void {
  for (const link of root.querySelectorAll(
    "[data-ib-show-tab]",
  ) as Iterable<TabLink>) {
    const tab = link.dataset.ibShowTab;
    if (!isBastionTab(tab)) continue;
    link.addEventListener("click", () => {
      select(tab);
      (
        root.querySelector(`[data-ib-tab="${tab}"]`) as TabElement | null
      )?.focus();
    });
  }
}

/**
 * Wires the tabs: a click or an arrow key shows its panel. Hands back the
 * way to show a tab, for links that open one.
 */
export function wireTabs(
  root: TabRoot,
  tabs: readonly BastionTab[],
  onSelect: (tab: BastionTab) => void,
): (tab: BastionTab) => void {
  const buttons = [...root.querySelectorAll("[data-ib-tab]")] as TabElement[];
  const panels = [
    ...root.querySelectorAll("[data-ib-panel]"),
  ] as PanelElement[];
  const select = (tab: BastionTab): void => {
    for (const button of buttons) {
      const on = button.dataset.ibTab === tab;
      button.setAttribute("aria-selected", String(on));
      button.tabIndex = on ? 0 : -1;
    }
    for (const panel of panels) panel.hidden = panel.dataset.ibPanel !== tab;
    onSelect(tab);
  };
  for (const button of buttons) {
    const tab = button.dataset.ibTab;
    if (!isBastionTab(tab)) continue;
    button.addEventListener("click", () => {
      select(tab);
    });
    button.addEventListener("keydown", (event) => {
      const next = nextTab(tabs, tab, event.key ?? "");
      if (!next) return;
      event.preventDefault();
      select(next);
      buttons.find((b) => b.dataset.ibTab === next)?.focus();
    });
  }
  return select;
}
