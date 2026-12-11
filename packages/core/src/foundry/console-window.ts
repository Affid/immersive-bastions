import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { wireChoiceButtons, type ChoiceDeps } from "./choice-buttons.ts";
import { applyAllHeld, heldEvents } from "./held-apply.ts";
import {
  consoleHtml,
  type ConsoleView,
  type ConsoleViewRow,
  type StartableCharacter,
} from "./console-view.ts";
import { readSlotInput } from "./facility-slots-read.ts";
import { freeSlots } from "../domain/next-steps.ts";
import { isFacility } from "./types.ts";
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
import type { ConsoleSetupDeps } from "./console-setup.ts";
import { liveConsoleSetup } from "./console-setup-live.ts";
import { checkSetup, isSetupFix, setupShown } from "../domain/setup-check.ts";
import {
  undoPart,
  wireUndo,
  type UndoRoot,
  type UndoUi,
} from "./console-undo.ts";
import type { RevertUi } from "./turn-undo-wiring.ts";
import type { GmAnswer } from "./gm-request.ts";
import { rowOrders, wireOrders, type OrdersRoot } from "./console-orders.ts";
import { busy, type BusyButton } from "./busy.ts";
import { consoleShows } from "./console-shows.ts";
import {
  createFiller,
  createPressKeeper,
  type PressKeeper,
} from "./focus-keep.ts";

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

/** A button: off while its work runs (docs/PLAN.md 13, item 354). */
type Pressable = Listening & BusyButton;

interface RowLike extends Pressable {
  readonly open: boolean;
  readonly dataset: Readonly<Record<string, string | undefined>>;
}

/** The window's content element, as far as the window touches it. */
interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelector(selector: string): Pressable | null;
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
  /** The setup checklist (PLAN.md 8.1); absent, the console has none. */
  readonly setup?: ConsoleSetupDeps;
  /** Opens a character's sheet on its Bastion tab; absent, names are text. */
  readonly openSheet?: (characterUuid: string) => void;
  /** Undo last turn (docs/PLAN-REVERT.md 3.8); absent, no button. */
  readonly revert?: RevertUi;
  readonly onError: (error: unknown) => void;
}

export interface ConsoleWindow {
  open(): void;
  /**
   * Draws an open console again, at most once a second, when the changed
   * document is one it shows (docs/PLAN.md 13, item 354).
   */
  refresh(changed?: unknown): void;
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

/** What the window keeps between draws: open rows, the steps, the checklist. */
interface ConsoleUiState {
  readonly wireAdvance: (content: ContentLike) => void;
  /** The checklist's fixes still running: off in every redraw. */
  readonly fixes: PressKeeper;
  readonly toggled: (uuid: string, isOpen: boolean) => void;
  readonly howToggled: (isOpen: boolean) => void;
  readonly showSetup: (shown: boolean) => void;
  readonly undo: UndoUi;
  readonly localize: (
    key: string,
    data?: Readonly<Record<string, string>>,
  ) => string;
}

/** The steps' fold and the names of characters who could start a bastion. */
function wireGuidance(
  content: ContentLike,
  deps: ConsoleDeps,
  ui: ConsoleUiState,
): void {
  const how = content.querySelector("details[data-ib-how]") as RowLike | null;
  // A browser fires toggle for a details drawn open: only a change counts.
  let shown = how?.open;
  how?.addEventListener("toggle", () => {
    if (how.open === shown) return;
    shown = how.open;
    ui.howToggled(shown);
  });
  for (const button of content.querySelectorAll("[data-ib-sheet]"))
    button.addEventListener("click", () => {
      const uuid = button.dataset.ibSheet;
      if (uuid) deps.openSheet?.(uuid);
    });
}

/** The checklist's Done, its fixes, and the toolbar's Setup. */
function wireSetup(
  content: ContentLike,
  deps: ConsoleDeps,
  ui: ConsoleUiState,
): void {
  const { setup } = deps;
  if (!setup) return;
  const finish = content.querySelector("[data-ib-setup='finish']");
  finish?.addEventListener("click", () => {
    // Drawn once Done is saved: before, the checklist would still show.
    busy(finish, () => setup.finish())
      .then(() => {
        ui.showSetup(false);
      })
      .catch(deps.onError);
  });
  content
    .querySelector("[data-ib-console='setup']")
    ?.addEventListener("click", () => {
      ui.showSetup(true);
    });
  const fixes = [...content.querySelectorAll("[data-ib-setup-fix]")];
  ui.fixes.keep(fixes);
  for (const button of fixes)
    button.addEventListener("click", () => {
      const fix = button.dataset.ibSetupFix;
      if (isSetupFix(fix))
        ui.fixes.press(button, () => setup.fix(fix)).catch(deps.onError);
    });
}

/** Undo last turn's button and preview; refusals told in the GM's words. */
function wireConsoleUndo(
  content: ContentLike,
  deps: ConsoleDeps,
  ui: ConsoleUiState,
): void {
  const { choices, revert } = deps;
  const tell = choices
    ? (answer: GmAnswer) => choices.tell(answer, `${MODULE_ID}.console.undo`)
    : undefined;
  wireUndo(
    content as unknown as UndoRoot,
    {
      ...(revert ? { revert } : {}),
      ...(tell ? { tell } : {}),
      port: deps.port,
      onError: deps.onError,
    },
    ui.undo,
    ui.localize,
  );
}

const ADVANCE = "[data-ib-console='advance']";

/**
 * Advance stays off from the press until dnd5e's confirm is answered and
 * the turn has run, in the redraws meanwhile too: dnd5e's confirm doesn't
 * block the window, and two confirms answered Yes would run two bastion
 * turns (docs/PLAN.md 13, item 354).
 */
function advanceWiring(deps: ConsoleDeps): (content: ContentLike) => void {
  let running = false;
  return (content) => {
    const button = content.querySelector(ADVANCE);
    if (!button) return;
    if (running) button.disabled = true;
    button.addEventListener("click", () => {
      if (running) return;
      running = true;
      busy(button, deps.advance)
        .catch(deps.onError)
        .finally(() => {
          running = false;
          const drawn = content.querySelector(ADVANCE);
          if (drawn) drawn.disabled = false;
        });
    });
  };
}

/** The buttons and rows of freshly drawn content. */
function wire(
  content: ContentLike,
  deps: ConsoleDeps,
  ui: ConsoleUiState,
): void {
  ui.wireAdvance(content);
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
  if (deps.choices) wireOrders(content as unknown as OrdersRoot, deps.choices);
  wireConsoleUndo(content, deps, ui);
  wireSetup(content, deps, ui);
  wireGuidance(content, deps, ui);
  for (const row of content.querySelectorAll("details[data-ib-row]"))
    row.addEventListener("toggle", () => {
      const uuid = row.dataset.ibRow;
      if (uuid) ui.toggled(uuid, row.open);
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
  const applyAll = content.querySelector("[data-ib-console='apply-all']");
  applyAll?.addEventListener("click", () => {
    busy(applyAll, () => applyAllHeld(characters, choices)).catch(deps.onError);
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

/** dnd5e's name for the character's bastion; empty when not given. */
function bastionNameOf(character: ActorDocument): string {
  const { bastion } = character.system as { bastion?: { name?: unknown } };
  return typeof bastion?.name === "string" ? bastion.name : "";
}

/** A row with the casters visiting the bastion and its waiting research. */
function withVisits(row: ConsoleRow, deps: ConsoleDeps): ConsoleViewRow {
  const character = deps.port.characters().find((c) => c.uuid === row.uuid);
  if (!character) return row;
  const bastion = findBastionActor(character, deps.port);
  return {
    ...row,
    img: character.img ?? null,
    bastionName: bastionNameOf(character),
    visits: roomVisits(character, bastion),
    ...(bastion
      ? {
          ...benefitsOf(character, bastion),
          orders: rowOrders(character, bastion, deps),
        }
      : {}),
  };
}

/** Characters whose level allows special facilities and who have none yet. */
function startable(deps: ConsoleDeps): readonly StartableCharacter[] {
  return deps.port
    .characters()
    .filter((character) => {
      if (character.items.filter(isFacility).length > 0) return false;
      const { level, chosen, advancement } = readSlotInput(character);
      return freeSlots(advancement ?? {}, level, chosen).special.max > 0;
    })
    .map((c) => ({ uuid: c.uuid, name: c.name }));
}

/** The checklist as it stands; undefined when it can't be read. */
async function setupOf(
  deps: ConsoleDeps,
  asked: boolean,
): Promise<ConsoleView["setup"]> {
  const { setup } = deps;
  if (!setup) return undefined;
  try {
    const facts = await setup.facts();
    const check = checkSetup(facts);
    const shown = asked || setupShown(check, setup.done());
    return {
      check,
      shown,
      bastionsOn: facts.bastionsOn,
      calendar: facts.calendar,
    };
  } catch (error: unknown) {
    deps.onError(error);
    return undefined;
  }
}

/** What the console shows now, and which windows its buttons open. */
async function viewOf(deps: ConsoleDeps, ui: Remembered): Promise<ConsoleView> {
  const { open } = ui;
  const setup = await setupOf(deps, ui.setupAsked);
  const undo = await undoPart(deps, ui.undoOpen, ui.unticked);
  const rows = consoleRows(deps).map((row) => withVisits(row, deps));
  return {
    ...(setup ? { setup } : {}),
    ...(undo ? { undo } : {}),
    ...(ui.howOpen === undefined ? {} : { howOpen: ui.howOpen }),
    startable: startable(deps),
    rows,
    lockAll: rows.some((r) => r.orders?.changeOrders && r.orders.open > 0),
    days: deps.port.turnDays(),
    open,
    run: deps.openRun !== undefined,
    roster: deps.openRoster !== undefined,
    bastion: deps.openBastion !== undefined,
    adopt: deps.openAdoption !== undefined,
  };
}

/** What the window remembers between draws. */
interface Remembered {
  /** The rows the GM opened, so a refresh keeps them open. */
  readonly open: ReadonlySet<string>;
  /** The GM asked for the checklist with Setup, after Done. */
  readonly setupAsked: boolean;
  /** The GM opened or folded the steps; absent, they follow the checklist. */
  readonly howOpen?: boolean;
  /** The undo's preview shows, and the characters the GM unticked. */
  readonly undoOpen: boolean;
  readonly unticked: ReadonlySet<string>;
}

function windowMemory() {
  let remembered: Remembered = {
    open: new Set(),
    setupAsked: false,
    undoOpen: false,
    unticked: new Set(),
  };
  return {
    get: (): Remembered => remembered,
    toggled: (uuid: string, isOpen: boolean): void => {
      const { open } = remembered;
      remembered = {
        ...remembered,
        open: isOpen
          ? new Set([...open, uuid])
          : new Set([...open].filter((u) => u !== uuid)),
      };
    },
    howToggled: (isOpen: boolean): void => {
      remembered = { ...remembered, howOpen: isOpen };
    },
    askSetup: (shown: boolean): void => {
      remembered = { ...remembered, setupAsked: shown };
    },
    showUndo: (shown: boolean): void => {
      remembered = { ...remembered, undoOpen: shown, unticked: new Set() };
    },
    tick: (uuid: string, on: boolean): void => {
      const rest = [...remembered.unticked].filter((u) => u !== uuid);
      remembered = {
        ...remembered,
        unticked: new Set(on ? rest : [...rest, uuid]),
      };
    },
  };
}

/** What the window's buttons change in its memory, then a redraw. */
function uiState(
  memory: ReturnType<typeof windowMemory>,
  redraw: () => void,
  localize: ConsoleUiState["localize"],
  wired: Pick<ConsoleUiState, "wireAdvance" | "fixes">,
): ConsoleUiState {
  return {
    ...wired,
    toggled: memory.toggled,
    howToggled: memory.howToggled,
    showSetup: (shown) => {
      memory.askSetup(shown);
      redraw();
    },
    undo: {
      toggle: () => {
        memory.showUndo(!memory.get().undoOpen);
        redraw();
      },
      close: () => {
        memory.showUndo(false);
        redraw();
      },
      tick: memory.tick,
    },
    localize,
  };
}

function consoleAppClass(
  base: ApplicationBase,
  deps: ConsoleDeps,
  localize: ConsoleUiState["localize"],
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  const memory = windowMemory();
  const wired = {
    wireAdvance: advanceWiring(deps),
    fixes: createPressKeeper(),
  };
  const filler = createFiller();
  return class ImmersiveBastionsConsole extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    override async _renderHTML(): Promise<unknown> {
      return consoleHtml(await viewOf(deps, memory.get()), localize);
    }

    override _replaceHTML(result: unknown, content: ContentLike): void {
      content.style.overflowY = "auto";
      if (this.element) this.element.style.maxHeight = "calc(100vh - 32px)";
      const redraw = () => {
        this.render().catch(deps.onError);
      };
      const ui = uiState(memory, redraw, localize, wired);
      filler.fill(content, typeof result === "string" ? result : "", () => {
        wire(content, deps, ui);
      });
    }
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
  const localize = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  const ConsoleApp = consoleAppClass(base, deps, localize);
  let app: ApplicationLike | undefined;
  const redraw = throttle(() => {
    app?.render().catch(deps.onError);
  }, REFRESH_MS);

  return {
    open: () => {
      app ??= new ConsoleApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
    refresh: (changed) => {
      // Not `rendered`, which is false mid-draw: Foundry queues a redraw
      // asked for then, and skips one for a closed window.
      if (app && consoleShows(changed)) redraw();
    },
  };
}

/** The console over the running Foundry, with its setup checklist. */
export function createLiveConsoleWindow(
  base: ApplicationBase,
  deps: ConsoleDeps,
): ConsoleWindow {
  const setup = liveConsoleSetup(deps.port, deps.settings);
  return createConsoleWindow(base, {
    ...deps,
    setup,
    openSheet: (uuid) => {
      setup.openSheet(uuid).catch(deps.onError);
    },
  });
}
