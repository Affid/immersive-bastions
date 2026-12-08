import { MODULE_ID } from "../constants.ts";
import type { BastionTab } from "./bastion-tab-names.ts";
import { panelHtml, tabsHtml, wireTabLinks, wireTabs } from "./bastion-tabs.ts";
import { wireGuideLinks } from "./guide-link.ts";
import type { ApplicationBase } from "./console-window.ts";
import { focused, type Focusable } from "./focused.ts";
import {
  focusedKey,
  refocus,
  restoreValues,
  typedValues,
} from "./focus-keep.ts";
import type { FoundryPort } from "./port.ts";
import { REFRESH_MS, throttle } from "./throttle.ts";
import type { Redraws } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Bastion window (docs/PLAN.md 8.9), one per character, for
 * its owners and the GM: a tab per part, every panel drawn, built in code
 * like the other windows and redrawn at most once a second. It keeps the
 * open tab and the scroll across redraws, puts the focus on the open tab
 * when it opens, and gives the focus back to what opened it when it
 * closes.
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** One tab: its content and how to wire it, given the window's deps. */
export interface TabPart<D> {
  readonly tab: BastionTab;
  html(character: ActorDocument, deps: D, l: Localize): string;
  wire(panel: Element, app: Redraws, character: ActorDocument, deps: D): void;
}

/** The header above the tabs, given the window's deps. */
export type HeaderPart<D> = (
  character: ActorDocument,
  deps: D,
  l: Localize,
) => string;

export interface BastionWindowBase {
  readonly port: FoundryPort;
  readonly onError: (error: unknown) => void;
}

export interface BastionWindows {
  /**
   * Opens the character's window, on a tab if one is named. The focus goes
   * back to `opener` on close: what had the focus when the open was asked
   * for, before the window's chunk loaded. With a facility, its card's
   * name takes the focus.
   */
  open(
    character: ActorDocument,
    tab?: BastionTab,
    opener?: Focusable | null,
    facilityId?: string,
  ): void;
  /** Draws the open windows again, at most once a second. */
  refresh(): void;
}

interface ContentLike {
  innerHTML: string;
  scrollTop?: number;
  contains?(node: unknown): boolean;
  querySelector(selector: string): unknown;
  querySelectorAll(selector: string): Iterable<unknown>;
}

interface ApplicationLike {
  readonly element: {
    readonly style: Record<string, string>;
    setAttribute?(name: string, value: string): void;
    querySelector?(selector: string): unknown;
  } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  _onClose?(options: object): void;
}

type BastionApp = ApplicationLike & {
  readonly character: ActorDocument;
  tab: BastionTab;
  /** Drawn once since it opened: the open tab has had the focus. */
  readonly drawn: boolean;
  /** What had the focus when it was opened, to give it back on close. */
  opener: Focusable | null;
};

const T = `${MODULE_ID}.bastion`;
const OPEN_TAB = '[data-ib-tab][aria-selected="true"]';

const windowOptions = {
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-bastion`, "dnd5e2"],
  window: {
    title: `${T}.title`,
    icon: "fa-solid fa-chess-rook",
    resizable: true,
  },
  position: { width: 640, height: "auto" },
};

/** The tabs and every tab's panel, the open one shown. */
function windowHtml<D extends BastionWindowBase>(
  app: BastionApp,
  deps: D,
  parts: readonly TabPart<D>[],
  header?: HeaderPart<D>,
): string {
  const l: Localize = (key, data) => deps.port.localize(key, data);
  const prefix = `${MODULE_ID}-bastion-${app.character.id}`;
  const tabs = parts.map((p) => p.tab);
  const panels = parts.map((part) =>
    panelHtml(part.tab, app.tab, prefix, part.html(app.character, deps, l)),
  );
  // Foundry focuses `[autofocus]` once it first shows the window.
  return [
    header?.(app.character, deps, l) ?? "",
    tabsHtml(tabs, app.tab, prefix, l, !app.drawn),
    ...panels,
  ].join("");
}

/** Wires the freshly drawn tabs and panels. */
function wireWindow<D extends BastionWindowBase>(
  app: BastionApp,
  content: ContentLike,
  deps: D,
  parts: readonly TabPart<D>[],
): void {
  const tabs = parts.map((p) => p.tab);
  const select = wireTabs(content, tabs, (tab) => {
    app.tab = tab;
  });
  if (tabs.includes("guide"))
    wireGuideLinks(content, () => {
      select("guide");
    });
  wireTabLinks(content, select);
  for (const part of parts) {
    const panel = content.querySelector(`[data-ib-panel="${part.tab}"]`);
    if (panel) part.wire(panel as Element, app, app.character, deps);
  }
}

/**
 * Puts the new HTML in, keeping the scroll, what was typed and the focus;
 * the focus goes to the open tab when its control is gone.
 */
function fill<D extends BastionWindowBase>(
  app: BastionApp,
  content: ContentLike,
  html: string,
  deps: D,
  parts: readonly TabPart<D>[],
): void {
  const scroll = content.scrollTop ?? 0;
  const focus = focusedKey(content);
  const values = typedValues(content);
  content.innerHTML = html;
  // Put back first, so the panels' wiring sees what was picked.
  restoreValues(content, values);
  wireWindow(app, content, deps, parts);
  content.scrollTop = scroll;
  if (!focus) return;
  // A tab with the focus hands it to the open tab, which may have changed
  // (opened on another tab); so does a control that is gone.
  const onTab =
    focus.startsWith(`#${MODULE_ID}-bastion-`) && focus.includes("-tab-");
  if (onTab || !refocus(content, focus)) refocus(content, OPEN_TAB);
}

function bastionAppClass<D extends BastionWindowBase>(
  base: ApplicationBase,
  deps: D,
  parts: readonly TabPart<D>[],
  header?: HeaderPart<D>,
): new (character: ActorDocument, tab: BastionTab) => BastionApp {
  const Base = base as unknown as new (options: object) => ApplicationLike;
  return class ImmersiveBastionsBastion extends Base {
    static DEFAULT_OPTIONS = windowOptions;
    readonly character: ActorDocument;
    drawn = false;
    opener: Focusable | null = null;
    /** What was last drawn: a redraw drawing the same changes nothing. */
    private drawnHtml: string | undefined;
    private shown: BastionTab;

    constructor(character: ActorDocument, tab: BastionTab) {
      super({ id: `${MODULE_ID}-bastion-${character.id}` });
      this.character = character;
      this.shown = tab;
    }

    get tab(): BastionTab {
      return this.shown;
    }

    /**
     * A tab picked inside the window shows its panel without a redraw, so
     * what was last drawn no longer matches it: the next draw fills again.
     */
    set tab(tab: BastionTab) {
      if (tab !== this.shown) this.drawnHtml = undefined;
      this.shown = tab;
    }

    get title(): string {
      return deps.port.localize(`${T}.title`, { name: this.character.name });
    }

    _renderHTML(): Promise<unknown> {
      return Promise.resolve(windowHtml(this, deps, parts, header));
    }

    _replaceHTML(result: unknown, content: ContentLike): void {
      const html = typeof result === "string" ? result : "";
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      if (html === this.drawnHtml) return;
      this.drawnHtml = html;
      fill(this, content, html, deps, parts);
      this.element?.setAttribute?.("aria-label", this.title);
      this.drawn = true;
    }

    override _onClose(options: object): void {
      super._onClose?.(options);
      this.opener?.focus?.();
      // Opened again, it draws afresh and takes the focus again.
      this.drawn = false;
      this.drawnHtml = undefined;
    }
  };
}

/** A document id, safe in a selector. */
const DOCUMENT_ID = /^[A-Za-z0-9]+$/;

/** Scrolls to a facility's card and puts the focus on its name. */
function showFacility(app: BastionApp, facilityId: string): void {
  if (!DOCUMENT_ID.test(facilityId)) return;
  const name = app.element?.querySelector?.(
    `[data-ib-room-card="${facilityId}"] [data-ib-room-sheet]`,
  ) as (Focusable & { scrollIntoView?(o: object): void }) | null | undefined;
  name?.scrollIntoView?.({ block: "nearest" });
  name?.focus?.();
}

export function createBastionWindows<D extends BastionWindowBase>(
  base: ApplicationBase,
  deps: D,
  parts: readonly TabPart<D>[],
  header?: HeaderPart<D>,
): BastionWindows {
  const BastionWindow = bastionAppClass(base, deps, parts, header);
  const apps = new Map<string, BastionApp>();
  const redraw = throttle(() => {
    for (const app of apps.values()) app.render().catch(deps.onError);
  }, REFRESH_MS);
  return {
    open: (character, tab, opener = focused(), facilityId) => {
      const first = parts[0]?.tab ?? "overview";
      const app =
        apps.get(character.uuid) ?? new BastionWindow(character, tab ?? first);
      if (tab) app.tab = tab;
      app.opener = opener;
      apps.set(character.uuid, app);
      app
        .render({ force: true })
        .then(() => {
          app.bringToFront?.();
          if (facilityId) showFacility(app, facilityId);
        })
        .catch(deps.onError);
    },
    refresh: () => {
      if (apps.size > 0) redraw();
    },
  };
}
