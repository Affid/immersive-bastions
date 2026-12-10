import { MODULE_ID } from "../constants.ts";
import type { BastionTab } from "./bastion-tab-names.ts";
import { panelHtml, tabsHtml, wireTabLinks, wireTabs } from "./bastion-tabs.ts";
import { wireGuideLinks } from "./guide-link.ts";
import type { ApplicationBase } from "./console-window.ts";
import { focused, type Focusable } from "./focused.ts";
import { createFiller, type Fillable, type FocusRule } from "./focus-keep.ts";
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

type ContentLike = Fillable;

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
  readonly title: string;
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
 * A tab with the focus hands it to the open tab, which may have changed
 * (opened on another tab); so does a control that is gone.
 */
const FOCUS: FocusRule = {
  instead: (key) =>
    key.startsWith(`#${MODULE_ID}-bastion-`) && key.includes("-tab-")
      ? OPEN_TAB
      : undefined,
  fallback: OPEN_TAB,
};

/**
 * The window's open tab and what it last drew: a redraw drawing the same
 * changes nothing (`createFiller`).
 */
class DrawState {
  readonly filler = createFiller();
  /** Drawn once since it opened: the open tab has had the focus. */
  drawn = false;
  private shown: BastionTab;

  constructor(tab: BastionTab) {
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
    if (tab !== this.shown) this.filler.forget();
    this.shown = tab;
  }

  /** Opened again, it draws afresh and takes the focus again. */
  closed(): void {
    this.drawn = false;
    this.filler.forget();
  }
}

/** Fills the window's content with its HTML, wired, unless it shows it. */
function fillWindow<D extends BastionWindowBase>(
  app: BastionApp,
  state: DrawState,
  result: unknown,
  content: ContentLike,
  deps: D,
  parts: readonly TabPart<D>[],
): void {
  const html = typeof result === "string" ? result : "";
  if (app.element) app.element.style.maxHeight = "calc(100vh - 32px)";
  const wire = () => {
    wireWindow(app, content, deps, parts);
  };
  if (!state.filler.fill(content, html, wire, FOCUS)) return;
  app.element?.setAttribute?.("aria-label", app.title);
  state.drawn = true;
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
    opener: Focusable | null = null;
    private readonly state: DrawState;

    constructor(character: ActorDocument, tab: BastionTab) {
      super({ id: `${MODULE_ID}-bastion-${character.id}` });
      this.character = character;
      this.state = new DrawState(tab);
    }

    get drawn(): boolean {
      return this.state.drawn;
    }

    get tab(): BastionTab {
      return this.state.tab;
    }

    set tab(tab: BastionTab) {
      this.state.tab = tab;
    }

    get title(): string {
      return deps.port.localize(`${T}.title`, { name: this.character.name });
    }

    _renderHTML(): Promise<unknown> {
      return Promise.resolve(windowHtml(this, deps, parts, header));
    }

    _replaceHTML(result: unknown, content: ContentLike): void {
      fillWindow(this, this.state, result, content, deps, parts);
    }

    override _onClose(options: object): void {
      super._onClose?.(options);
      this.opener?.focus?.();
      this.state.closed();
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
