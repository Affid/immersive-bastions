import { MODULE_ID } from "../constants.ts";
import {
  AVAILABILITIES,
  readWeeks,
  type Availability,
  type StopChoice,
} from "../domain/run.ts";
import type { ApplicationBase } from "./console-window.ts";
import { createFiller, type Filler } from "./focus-keep.ts";
import type { RunResult, Runner } from "./run-control.ts";
import type { StopInfo } from "./run-issue.ts";
import { REFRESH_MS, throttle } from "./throttle.ts";
import { ownerPreview, runOwners, type PreviewDeps } from "./run-preview.ts";
import {
  doneHtml,
  ownerPreviewHtml,
  playLabel,
  runningHtml,
  runSetupHtml,
  type RunSetupView,
} from "./run-view.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface RunWindowDeps extends PreviewDeps {
  readonly runner: Runner;
  readonly calendar: () => boolean;
  readonly ask: (stop: StopInfo) => Promise<StopChoice>;
  readonly onError: (error: unknown) => void;
}

/** After a clock jump made elsewhere: the missed weeks, and the days passed. */
export interface Jump {
  readonly weeks: number;
  readonly days: number;
}

export interface RunWindow {
  /** Opens the setup; after a clock jump, filled in to play the missed weeks. */
  open(jump?: Jump): void;
  /** Draws an open setup again, at most once a second: plans and coins change. */
  refresh(): void;
}

interface Field {
  value: string;
  checked: boolean;
  disabled: boolean;
  hidden: boolean;
  textContent: string | null;
  innerHTML: string;
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(event: string, fn: () => void): void;
}

interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelector(selector: string): Field | null;
  querySelectorAll(selector: string): Iterable<Field>;
}

/** What wiring the setup needs besides the content and the store. */
interface SetupWiring {
  readonly deps: RunWindowDeps;
  readonly l: Localize;
  readonly filler: Filler;
}

interface ApplicationLike {
  render(options?: object): Promise<unknown>;
  bringToFront?(): void;
  _renderHTML(context: object, options: object): Promise<unknown>;
  _replaceHTML(result: unknown, content: ContentLike, options: object): void;
}

type Phase =
  | { readonly kind: "setup" }
  | { readonly kind: "running"; readonly week: number; readonly weeks: number }
  | { readonly kind: "done"; readonly result: RunResult };

interface State {
  readonly weeks: string;
  readonly moveClock: boolean;
  readonly chosen: ReadonlyMap<string, Availability>;
  readonly phase: Phase;
  readonly stopping: boolean;
  readonly jump: Jump | undefined;
}

const START: State = {
  weeks: "4",
  moveClock: false,
  chosen: new Map(),
  phase: { kind: "setup" },
  stopping: false,
  jump: undefined,
};

const windowOptions = {
  id: `${MODULE_ID}-run`,
  tag: "section",
  classes: [`${MODULE_ID}-window`, `${MODULE_ID}-run`, "dnd5e2"],
  window: {
    title: `${MODULE_ID}.run.title`,
    icon: "fa-solid fa-forward",
    resizable: true,
  },
  position: { width: 560, height: "auto" },
};

/** The window's state, replaced whole on each change. */
interface Store {
  get(): State;
  /** Changes the state and draws the window again, unless `redraw` is false. */
  set(patch: Partial<State>, redraw?: boolean): void;
}

function createStore(draw: () => void): Store {
  let state = START;
  return {
    get: () => state,
    set: (patch, redraw = true) => {
      state = { ...state, ...patch };
      if (redraw) draw();
    },
  };
}

function owners(store: Store, deps: RunWindowDeps) {
  const { chosen } = store.get();
  return runOwners(deps).map((row) => ({
    ...row,
    availability: chosen.get(row.uuid) ?? row.availability,
  }));
}

function setupView(store: Store, deps: RunWindowDeps): RunSetupView {
  const state = store.get();
  const weeks = readWeeks(state.weeks) ?? 1;
  return {
    weeks: state.weeks,
    moveClock: state.moveClock,
    calendar: deps.calendar(),
    turnDays: deps.port.turnDays(),
    owners: owners(store, deps).map((o) => ({
      ...o,
      preview: ownerPreview(o.character, o.availability, weeks, deps),
    })),
    ...(state.jump ? { jump: { days: state.jump.days } } : {}),
  };
}

function html(store: Store, deps: RunWindowDeps, l: Localize): string {
  const { phase, stopping } = store.get();
  if (phase.kind === "running")
    return runningHtml(phase.week, phase.weeks, stopping, l);
  if (phase.kind === "done") return doneHtml(phase.result, l);
  return runSetupHtml(setupView(store, deps), l);
}

function play(store: Store, deps: RunWindowDeps): void {
  const state = store.get();
  const weeks = readWeeks(state.weeks);
  // A second press before the window shows the run starts nothing.
  if (weeks === undefined || state.phase.kind !== "setup") return;
  const request = {
    weeks,
    // After a jump the clock has moved already (docs/PLAN.md 13, item 17).
    moveClock: state.jump ? false : state.moveClock,
    timePassed: state.jump !== undefined,
    owners: owners(store, deps).map((o) => ({
      characterUuid: o.uuid,
      availability: o.availability,
    })),
  };
  store.set({ phase: { kind: "running", week: 0, weeks }, stopping: false });
  deps.runner
    .run(request, {
      ask: deps.ask,
      progress: (week, total) => {
        store.set({ phase: { kind: "running", week, weeks: total } });
      },
      stopRequested: () => store.get().stopping,
    })
    .then((result) => {
      if (result.kind === "failed") deps.onError(result.error);
      store.set({ phase: { kind: "done", result } });
    })
    .catch((error: unknown) => {
      deps.onError(error);
      store.set({
        phase: { kind: "done", result: { kind: "failed", weeks: 0, error } },
      });
    });
}

/**
 * What the typed weeks change, changed in place: Play's words and state,
 * the hint and each preview. Drawing the window again would replace Play
 * between a press and its release, and lose the click (docs/PLAN.md 13, item 354).
 */
function weeksTyped(
  content: ContentLike,
  store: Store,
  { deps, l, filler }: SetupWiring,
): void {
  const view = setupView(store, deps);
  const weeks = readWeeks(view.weeks);
  const play = content.querySelector("[data-ib-run='play']");
  if (play) play.disabled = weeks === undefined || view.owners.length === 0;
  const label = content.querySelector("[data-ib-run-label]");
  if (label) label.textContent = playLabel(weeks, l);
  const bad = content.querySelector("[data-ib-run-bad]");
  if (bad) bad.hidden = weeks !== undefined;
  for (const box of content.querySelectorAll("[data-ib-run-preview]")) {
    const owner = view.owners.find((o) => o.uuid === box.dataset.ibRunPreview);
    if (owner) box.innerHTML = ownerPreviewHtml(owner, view, l);
  }
  // What shows no longer matches what was drawn: the next draw fills.
  filler.forget();
}

function wireSetup(
  content: ContentLike,
  store: Store,
  wiring: SetupWiring,
): void {
  const { deps } = wiring;
  const weeks = content.querySelector("[name='weeks']");
  weeks?.addEventListener("input", () => {
    store.set({ weeks: weeks.value }, false);
    weeksTyped(content, store, wiring);
  });
  const clock = content.querySelector("[name='moveClock']");
  clock?.addEventListener("change", () => {
    store.set({ moveClock: clock.checked }, false);
  });
  for (const select of content.querySelectorAll("select[data-ib-run-owner]"))
    select.addEventListener("change", () => {
      const uuid = select.dataset.ibRunOwner;
      const picked = AVAILABILITIES.find((a) => a === select.value);
      if (uuid && picked)
        store.set({ chosen: new Map([...store.get().chosen, [uuid, picked]]) });
    });
  content
    .querySelector("[data-ib-run='play']")
    ?.addEventListener("click", () => {
      play(store, deps);
    });
}

function wire(content: ContentLike, store: Store, wiring: SetupWiring): void {
  if (store.get().phase.kind === "setup") wireSetup(content, store, wiring);
  content
    .querySelector("[data-ib-run='stop']")
    ?.addEventListener("click", () => {
      store.set({ stopping: true });
    });
  content
    .querySelector("[data-ib-run='back']")
    ?.addEventListener("click", () => {
      // A new run from here is an ordinary one, whatever opened the window.
      store.set({ phase: { kind: "setup" }, jump: undefined });
    });
}

function runAppClass(
  base: ApplicationBase,
  store: Store,
  wiring: SetupWiring,
): new () => ApplicationLike {
  const Base = base as unknown as new () => ApplicationLike;
  const { deps, l, filler } = wiring;
  return class ImmersiveBastionsRun extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    override _renderHTML(): Promise<unknown> {
      return Promise.resolve(html(store, deps, l));
    }

    override _replaceHTML(result: unknown, content: ContentLike): void {
      content.style.overflowY = "auto";
      const drawn = typeof result === "string" ? result : "";
      filler.fill(content, drawn, () => {
        wire(content, store, wiring);
      });
    }
  };
}

/** "Play through weeks": set up, preview, play, and say how it went. */
export function createRunWindow(
  base: ApplicationBase,
  deps: RunWindowDeps,
): RunWindow {
  const l: Localize = (key, data) => deps.port.localize(key, data);
  const wiring: SetupWiring = { deps, l, filler: createFiller() };
  let app: ApplicationLike | undefined;
  const store = createStore(() => {
    app?.render().catch(deps.onError);
  });
  const redraw = throttle(() => {
    app?.render().catch(deps.onError);
  }, REFRESH_MS);
  const RunApp = runAppClass(base, store, wiring);

  return {
    open: (jump) => {
      // A new run starts from the Bastion tab's presence; a playing one stays.
      if (store.get().phase.kind !== "running")
        store.set(
          {
            ...START,
            moveClock: store.get().moveClock,
            ...(jump ? { weeks: String(jump.weeks), jump } : {}),
          },
          false,
        );
      app ??= new RunApp();
      const shown = app;
      shown
        .render({ force: true })
        .then(() => shown.bringToFront?.())
        .catch(deps.onError);
    },
    refresh: () => {
      // A run draws itself as it goes; only the setup's preview goes stale.
      if (app && store.get().phase.kind === "setup") redraw();
    },
  };
}
