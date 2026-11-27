import { MODULE_ID } from "../constants.ts";
import {
  AVAILABILITIES,
  readWeeks,
  type Availability,
  type StopChoice,
} from "../domain/run.ts";
import { REFRESH_MS, type ApplicationBase } from "./console-window.ts";
import type { RunResult, Runner } from "./run-control.ts";
import type { StopInfo } from "./run-issue.ts";
import { throttle } from "./throttle.ts";
import { ownerPreview, runOwners, type PreviewDeps } from "./run-preview.ts";
import {
  doneHtml,
  runningHtml,
  runSetupHtml,
  stopHtml,
  type RunSetupView,
} from "./run-view.ts";

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

/** Foundry's DialogV2 as a question: the action picked, or null when closed. */
export type Choose = (
  title: string,
  content: string,
  buttons: readonly { readonly action: string; readonly label: string }[],
) => Promise<string | null>;

/** Asks the GM at a stop; closing the dialog stops the run. */
export function askWith(
  choose: Choose,
  l: Localize,
): (stop: StopInfo) => Promise<StopChoice> {
  return async (stop) => {
    const buttons = stop.choices.map((c) => ({
      action: c,
      label: l(`${MODULE_ID}.run.choice.${c}`),
    }));
    const picked = await choose(
      l(`${MODULE_ID}.run.stop.title`),
      stopHtml(stop, l),
      buttons,
    );
    return stop.choices.find((c) => c === picked) ?? "stop";
  };
}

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
  readonly dataset: Readonly<Record<string, string | undefined>>;
  addEventListener(event: string, fn: () => void): void;
}

interface ContentLike {
  innerHTML: string;
  readonly style: Record<string, string>;
  querySelector(selector: string): Field | null;
  querySelectorAll(selector: string): Iterable<Field>;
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
  classes: [`${MODULE_ID}-run`],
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
  if (weeks === undefined) return;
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

function wireSetup(
  content: ContentLike,
  store: Store,
  deps: RunWindowDeps,
): void {
  const weeks = content.querySelector("[name='weeks']");
  weeks?.addEventListener("change", () => {
    store.set({ weeks: weeks.value });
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

function wire(content: ContentLike, store: Store, deps: RunWindowDeps): void {
  if (store.get().phase.kind === "setup") wireSetup(content, store, deps);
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

/** "Play through weeks": set up, preview, play, and say how it went. */
export function createRunWindow(
  base: ApplicationBase,
  deps: RunWindowDeps,
): RunWindow {
  const Base = base as unknown as new () => ApplicationLike;
  const l: Localize = (key, data) => deps.port.localize(key, data);
  let app: ApplicationLike | undefined;
  const store = createStore(() => {
    app?.render().catch(deps.onError);
  });
  const redraw = throttle(() => {
    app?.render().catch(deps.onError);
  }, REFRESH_MS);

  class ImmersiveBastionsRun extends Base {
    static DEFAULT_OPTIONS = windowOptions;

    override _renderHTML(): Promise<unknown> {
      return Promise.resolve(html(store, deps, l));
    }

    override _replaceHTML(result: unknown, content: ContentLike): void {
      content.innerHTML = typeof result === "string" ? result : "";
      content.style.overflowY = "auto";
      wire(content, store, deps);
    }
  }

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
      app ??= new ImmersiveBastionsRun();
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
