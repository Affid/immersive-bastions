import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { wireChoiceButtons, type ChoiceDeps } from "./choice-buttons.ts";
import { applyAllHeld, heldEvents } from "./held-apply.ts";
import {
  consoleHtml,
  type ConsoleView,
  type ConsoleViewRow,
} from "./console-view.ts";
import {
  consoleRows,
  type ConsoleRow,
  type ForecastDeps,
} from "./forecast-read.ts";
import { roomVisits } from "./room-visits.ts";
import { waitingResearch } from "./research-list.ts";
import { waitingTrainings } from "./training-read.ts";
import { meditationOf } from "./benefit-overview.ts";
import { waitingRestChoices } from "./rest-read.ts";
import { REFRESH_MS, throttle } from "./throttle.ts";
import type { ActorDocument } from "./types.ts";

/** Foundry's ApplicationV2 class, passed in so tests can give a fake. */
export type ApplicationBase = abstract new (...args: never[]) => object;

/** The parts of ApplicationV2 the window overrides or calls. */
interface ApplicationLike {
  readonly element: { readonly style: Record<string, string> } | null;
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  _renderHTML(context: object, options: object): Promise<unknown>;
  _replaceHTML(result: unknown, content: ContentLike, options: object): void;
}

interface Listening {
  addEventListener(event: string, fn: () => void): void;
}

interface RowLike extends Listening {
  readonly open: boolean;
  readonly dataset: Readonly<Record<string, string | undefined>>;
}

/** The window's content element, as far as the window touches it. */
interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelector(selector: string): Listening | null;
  querySelectorAll(selector: string): Iterable<RowLike>;
}

export interface ConsoleDeps extends ForecastDeps {
  /** dnd5e's own turn: its confirmation, then every bastion advances. */
  readonly advance: () => Promise<unknown>;
  /** Opens "Play through weeks"; absent when it isn't available. */
  readonly openRun?: () => void;
  /** Opens a character's roster; absent when it isn't available. */
  readonly openRoster?: (characterUuid: string) => void;
  /** Opens a character's Bastion window; absent when it isn't available. */
  readonly openBastion?: (characterUuid: string) => void;
  /** Opens the adoption wizard; absent when it isn't available. */
  readonly openAdoption?: () => void;
  /** Wires the GM's buttons for waiting research (docs/PLAN.md 8.6). */
  readonly wireResearch?: (root: ParentNode) => void;
  /** Answers held events: Apply, Dismiss, Apply all (PLAN.md 8.7). */
  readonly choices?: ChoiceDeps;
  readonly onError: (error: unknown) => void;
}

export interface ConsoleWindow {
  open(): void;
  /** Draws an open console again, at most once a second. */
  refresh(): void;
}

const windowOptions = {
  id: `${MODULE_ID}-console`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-console`, "dnd5e2"],
  window: {
    title: `${MODULE_ID}.console.title`,
    icon: "fa-solid fa-chess-rook",
    resizable: true,
  },
  position: { width: 600, height: "auto" },
};

/** The buttons and rows of freshly drawn content. */
function wire(
  content: ContentLike,
  deps: ConsoleDeps,
  toggled: (uuid: string, isOpen: boolean) => void,
): void {
  content
    .querySelector("[data-ib-console='advance']")
    ?.addEventListener("click", () => {
      deps.advance().catch(deps.onError);
    });
  content
    .querySelector("[data-ib-console='run']")
    ?.addEventListener("click", () => deps.openRun?.());
  content
    .querySelector("[data-ib-console='adopt']")
    ?.addEventListener("click", () => deps.openAdoption?.());
  for (const button of content.querySelectorAll("[data-ib-bastion]"))
    button.addEventListener("click", () => {
      const uuid = button.dataset.ibBastion;
      if (uuid) deps.openBastion?.(uuid);
    });
  for (const button of content.querySelectorAll("[data-ib-roster]"))
    button.addEventListener("click", () => {
      const uuid = button.dataset.ibRoster;
      if (uuid) deps.openRoster?.(uuid);
    });
  deps.wireResearch?.(content as unknown as ParentNode);
  wireHeld(content, deps);
  for (const row of content.querySelectorAll("details[data-ib-row]"))
    row.addEventListener("toggle", () => {
      const uuid = row.dataset.ibRow;
      if (uuid) toggled(uuid, row.open);
    });
}

/** The held events' Apply and Dismiss, per character, and Apply all. */
function wireHeld(content: ContentLike, deps: ConsoleDeps): void {
  const { choices } = deps;
  if (!choices) return;
  const characters = deps.port.characters();
  const root = content as unknown as Pick<HTMLElement, "querySelectorAll">;
  for (const character of characters)
    wireChoiceButtons(root, character, choices);
  content
    .querySelector("[data-ib-console='apply-all']")
    ?.addEventListener("click", () => {
      applyAllHeld(characters, choices).catch(deps.onError);
    });
}

/** What waits for the GM and the owner, and Fortify Self under way. */
function benefitsOf(
  character: ActorDocument,
  bastion: ActorDocument,
): Pick<
  ConsoleViewRow,
  "research" | "trainings" | "restChoices" | "meditation" | "held"
> {
  const meditation = meditationOf(character, bastion);
  return {
    held: heldEvents(bastion).map((c) => ({
      id: c.id,
      event: c.event ?? "all-is-well",
    })),
    research: waitingResearch(bastion),
    trainings: waitingTrainings(bastion).length,
    restChoices: waitingRestChoices(bastion).length,
    ...(meditation ? { meditation } : {}),
  };
}

/** A row with the casters visiting the bastion and its waiting research. */
function withVisits(row: ConsoleRow, deps: ConsoleDeps): ConsoleViewRow {
  const character = deps.port.characters().find((c) => c.uuid === row.uuid);
  if (!character) return row;
  const bastion = findBastionActor(character, deps.port);
  return {
    ...row,
    visits: roomVisits(character, bastion),
    ...(bastion ? benefitsOf(character, bastion) : {}),
  };
}

/** What the console shows now, and which windows its buttons open. */
function viewOf(deps: ConsoleDeps, open: ReadonlySet<string>): ConsoleView {
  return {
    rows: consoleRows(deps).map((row) => withVisits(row, deps)),
    days: deps.port.turnDays(),
    open,
    run: deps.openRun !== undefined,
    roster: deps.openRoster !== undefined,
    bastion: deps.openBastion !== undefined,
    adopt: deps.openAdoption !== undefined,
  };
}

/**
 * The GM's Turn Console: what the next bastion turn does, per character
 * and room. Built in code (no templates), with every name escaped.
 */
export function createConsoleWindow(
  base: ApplicationBase,
  deps: ConsoleDeps,
): ConsoleWindow {
  const Base = base as unknown as new () => ApplicationLike;
  const localize = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  // Which rows the GM opened, so a refresh keeps them open.
  let open: ReadonlySet<string> = new Set();

  const toggled = (uuid: string, isOpen: boolean): void => {
    open = isOpen
      ? new Set([...open, uuid])
      : new Set([...open].filter((u) => u !== uuid));
  };

  class ImmersiveBastionsConsole extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    override _renderHTML(): Promise<unknown> {
      return Promise.resolve(consoleHtml(viewOf(deps, open), localize));
    }

    override _replaceHTML(result: unknown, content: ContentLike): void {
      content.innerHTML = typeof result === "string" ? result : "";
      content.style.overflowY = "auto";
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      wire(content, deps, toggled);
    }
  }

  let app: ImmersiveBastionsConsole | undefined;
  const redraw = throttle(() => {
    app?.render().catch(deps.onError);
  }, REFRESH_MS);

  return {
    open: () => {
      app ??= new ImmersiveBastionsConsole();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
    refresh: () => {
      // Not `rendered`, which is false mid-draw: Foundry queues a redraw
      // asked for then, and skips one for a closed window.
      if (app) redraw();
    },
  };
}
