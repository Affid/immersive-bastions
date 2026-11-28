import { MODULE_ID } from "../constants.ts";
import {
  panelHtml,
  tabsHtml,
  wireTabs,
  type BastionTab,
} from "./bastion-tabs.ts";
import type { ApplicationBase } from "./console-window.ts";
import { focusedKey, refocus } from "./focus-keep.ts";
import type { FoundryPort } from "./port.ts";
import { throttle } from "./throttle.ts";
import type { Redraws } from "./turn-panel.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Bastion window (docs/PLAN-ROOM-PRESETS.md 5), one per character, for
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

export interface BastionWindowBase {
  readonly port: FoundryPort;
  readonly onError: (error: unknown) => void;
}

export interface BastionWindows {
  /** Opens the character's window, on a tab if one is named. */
  open(character: ActorDocument, tab?: BastionTab): void;
  /** Draws the open windows again, at most once a second. */
  refresh(): void;
}

interface Focusable {
  focus?(): void;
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
  } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  _onClose?(options: object): void;
}

type BastionApp = ApplicationLike & {
  readonly character: ActorDocument;
  tab: BastionTab;
  /** Drawn once already: the open tab has had the focus. */
  readonly drawn: boolean;
};

const T = `${MODULE_ID}.bastion`;
const REFRESH_MS = 1000;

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

/** What has the focus now, to give it back on close. */
function focused(): Focusable | null {
  const doc = (globalThis as { document?: { activeElement?: Focusable } })
    .document;
  return doc?.activeElement ?? null;
}

/** The tabs and every tab's panel, the open one shown. */
function windowHtml<D extends BastionWindowBase>(
  app: BastionApp,
  deps: D,
  parts: readonly TabPart<D>[],
): string {
  const l: Localize = (key, data) => deps.port.localize(key, data);
  const prefix = `${MODULE_ID}-bastion-${app.character.id}`;
  const tabs = parts.map((p) => p.tab);
  const panels = parts.map((part) =>
    panelHtml(part.tab, app.tab, prefix, part.html(app.character, deps, l)),
  );
  // Foundry focuses `[autofocus]` once it first shows the window.
  return [tabsHtml(tabs, app.tab, prefix, l, !app.drawn), ...panels].join("");
}

/** Wires the freshly drawn tabs and panels. */
function wireWindow<D extends BastionWindowBase>(
  app: BastionApp,
  content: ContentLike,
  deps: D,
  parts: readonly TabPart<D>[],
): void {
  wireTabs(
    content,
    parts.map((p) => p.tab),
    (tab) => {
      app.tab = tab;
    },
  );
  for (const part of parts) {
    const panel = content.querySelector(`[data-ib-panel="${part.tab}"]`);
    if (panel) part.wire(panel as Element, app, app.character, deps);
  }
}

function bastionAppClass<D extends BastionWindowBase>(
  base: ApplicationBase,
  deps: D,
  parts: readonly TabPart<D>[],
): new (character: ActorDocument, tab: BastionTab) => BastionApp {
  const Base = base as unknown as new (options: object) => ApplicationLike;
  return class ImmersiveBastionsBastion extends Base {
    static DEFAULT_OPTIONS = windowOptions;
    readonly character: ActorDocument;
    tab: BastionTab;
    drawn = false;
    private readonly opener = focused();

    constructor(character: ActorDocument, tab: BastionTab) {
      super({ id: `${MODULE_ID}-bastion-${character.id}` });
      this.character = character;
      this.tab = tab;
    }

    get title(): string {
      return deps.port.localize(`${T}.title`, { name: this.character.name });
    }

    _renderHTML(): Promise<unknown> {
      return Promise.resolve(windowHtml(this, deps, parts));
    }

    _replaceHTML(result: unknown, content: ContentLike): void {
      const scroll = content.scrollTop ?? 0;
      const focus = focusedKey(content);
      content.innerHTML = typeof result === "string" ? result : "";
      wireWindow(this, content, deps, parts);
      content.scrollTop = scroll;
      refocus(content, focus);
      this.element?.setAttribute?.("aria-label", this.title);
      this.drawn = true;
    }

    override _onClose(options: object): void {
      super._onClose?.(options);
      this.opener?.focus?.();
    }
  };
}

export function createBastionWindows<D extends BastionWindowBase>(
  base: ApplicationBase,
  deps: D,
  parts: readonly TabPart<D>[],
): BastionWindows {
  const BastionWindow = bastionAppClass(base, deps, parts);
  const apps = new Map<string, BastionApp>();
  const redraw = throttle(() => {
    for (const app of apps.values()) app.render().catch(deps.onError);
  }, REFRESH_MS);
  return {
    open: (character, tab) => {
      const first = parts[0]?.tab ?? "overview";
      const app =
        apps.get(character.uuid) ?? new BastionWindow(character, tab ?? first);
      if (tab) app.tab = tab;
      apps.set(character.uuid, app);
      app
        .render({ force: true })
        .then(() => app.bringToFront?.())
        .catch(deps.onError);
    },
    refresh: () => {
      if (apps.size > 0) redraw();
    },
  };
}
