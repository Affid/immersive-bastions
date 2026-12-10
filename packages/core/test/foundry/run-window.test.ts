import { describe, expect, it, vi } from "vitest";
import type { StopChoice } from "../../src/domain/run.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import type {
  RunRequest,
  RunResult,
  RunUi,
  Runner,
} from "../../src/foundry/run-control.ts";
import {
  createRunWindow,
  type RunWindowDeps,
} from "../../src/foundry/run-window.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

type Handler = () => void;

class FakeElement {
  readonly listeners = new Map<string, Handler>();
  value = "";
  checked = false;
  disabled = false;
  hidden = false;
  textContent = "";
  innerHTML = "";
  readonly dataset: Record<string, string>;
  constructor(dataset: Record<string, string> = {}) {
    this.dataset = dataset;
  }
  addEventListener(event: string, fn: Handler): void {
    this.listeners.set(event, fn);
  }
  fire(event: string): void {
    this.listeners.get(event)?.();
  }
}

/** The window's content: one fake element per selector it asks for. */
class FakeContent {
  innerHTML = "";
  readonly style: Record<string, string> = {};
  readonly elements = new Map<string, FakeElement>();
  owners: FakeElement[] = [];
  previews: FakeElement[] = [];
  querySelector(selector: string): FakeElement {
    const found = this.elements.get(selector) ?? new FakeElement();
    this.elements.set(selector, found);
    return found;
  }
  querySelectorAll(selector = ""): FakeElement[] {
    return selector.includes("preview") ? this.previews : this.owners;
  }
}

class FakeApplication {
  static last: FakeApplication | undefined;
  readonly content = new FakeContent();
  element = null;
  renders = 0;
  constructor() {
    FakeApplication.last = this;
  }
  async render(): Promise<this> {
    this.renders += 1;
    this._replaceHTML(await this._renderHTML(), this.content);
    return this;
  }
  bringToFront(): void {
    // Shown.
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(_result: unknown, _content: FakeContent): void {
    // Replaced by the window.
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  await ensureStorage(world, character);
  let finish: (result: RunResult) => void = () => undefined;
  const calls: { request: RunRequest; ui: RunUi }[] = [];
  const runner: Runner = {
    run: (request, ui) => {
      calls.push({ request, ui });
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    isRunning: () => false,
    holdInRun: () => false,
    install: () => undefined,
  };
  const deps: RunWindowDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
    runner,
    calendar: () => false,
    ask: vi.fn(() => Promise.resolve("stop" as StopChoice)),
    onError: vi.fn(),
  };
  const runWindow = createRunWindow(FakeApplication, deps);
  runWindow.open();
  await flush();
  const app = () => {
    if (!FakeApplication.last) throw new Error("No window");
    return FakeApplication.last;
  };
  const el = (selector: string) => app().content.querySelector(selector);
  return {
    world,
    character,
    deps,
    app,
    el,
    calls,
    finish: (r: RunResult) => {
      finish(r);
    },
  };
}

describe("the run window", () => {
  it("shares the windows' style scope and dnd5e's look, as the other windows do", async () => {
    const { app } = await setup();

    const made = app().constructor as unknown as {
      DEFAULT_OPTIONS: { classes: readonly string[] };
    };

    expect(made.DEFAULT_OPTIONS.classes).toEqual(
      expect.arrayContaining(["immersive-bastions-window", "dnd5e2"]),
    );
  });

  it("opens on the setup, with each owner and a preview", async () => {
    const { app } = await setup();

    expect(app().content.innerHTML).toContain(`data-ib-run-owner="Actor.`);
    expect(app().content.innerHTML).toContain(`data-ib-run="play"`);
  });

  it("keeps the weeks as they are typed, with no redraw, and Play takes them on the first press", async () => {
    // Arrange: a redraw between the press and the release lost the click
    const { app, el, calls } = await setup();
    const weeks = el("[name='weeks']");
    const renders = app().renders;

    // Act
    weeks.value = "6";
    weeks.fire("input");
    weeks.fire("change");
    const label = el("[data-ib-run-label]").textContent;
    el("[data-ib-run='play']").fire("click");
    await flush();

    // Assert
    expect(label).toContain(`run.play {"weeks":"6"}`);
    expect(calls[0]?.request.weeks).toBe(6);
    expect(renders).toBe(1);
  });

  it("previews the typed weeks in place, and turns Play off for an impossible number", async () => {
    // Arrange
    const { app, el, character } = await setup();
    const preview = new FakeElement({ ibRunPreview: character.uuid });
    app().content.previews = [preview];
    const weeks = el("[name='weeks']");

    // Act
    weeks.value = "2";
    weeks.fire("input");
    const twoWeeks = preview.innerHTML;
    const badBefore = el("[data-ib-run-bad]").hidden;
    weeks.value = "99";
    weeks.fire("input");

    // Assert
    expect(twoWeeks).toContain("run.preview");
    expect(badBefore).toBe(true);
    expect(el("[data-ib-run-bad]").hidden).toBe(false);
    expect(el("[data-ib-run='play']").disabled).toBe(true);
    expect(el("[data-ib-run-label]").textContent).toContain(
      `run.play {"weeks":"0"}`,
    );
  });

  it("draws the typed weeks when something else draws it again", async () => {
    // Arrange
    const { app, el } = await setup();
    const weeks = el("[name='weeks']");
    weeks.value = "9";
    weeks.fire("input");

    // Act
    await app().render();

    // Assert
    expect(app().content.innerHTML).toContain(`value="9"`);
  });

  it("plays with the chosen weeks, clock and availability", async () => {
    // Arrange
    const { app, el, calls, character } = await setup();
    el("[name='moveClock']").checked = true;
    el("[name='moveClock']").fire("change");
    const owner = new FakeElement({ ibRunOwner: character.uuid });
    owner.value = "away";
    app().content.owners = [owner];
    await app().render();
    owner.fire("change");
    await flush();

    // Act
    el("[data-ib-run='play']").fire("click");
    await flush();

    // Assert
    expect(calls[0]?.request).toEqual({
      weeks: 4,
      moveClock: true,
      timePassed: false,
      owners: [{ characterUuid: character.uuid, availability: "away" }],
    });
  });

  it("plays once when Play is pressed twice", async () => {
    // Arrange
    const { el, calls } = await setup();
    const play = el("[data-ib-run='play']");

    // Act
    play.fire("click");
    play.fire("click");
    await flush();

    // Assert
    expect(calls).toHaveLength(1);
  });

  it("shows the week being played, stops on request, then how it went", async () => {
    // Arrange
    const { app, el, calls, finish } = await setup();
    el("[data-ib-run='play']").fire("click");
    await flush();
    const ui = calls[0]?.ui;

    // Act
    ui?.progress(2, 4);
    await flush();
    const running = app().content.innerHTML.replaceAll("&quot;", '"');
    el("[data-ib-run='stop']").fire("click");
    const stopping = ui?.stopRequested();
    finish({ kind: "stopped", weeks: 2 });
    await flush();

    // Assert
    expect(running).toContain(`run.running {"week":"2","weeks":"4"}`);
    expect(stopping).toBe(true);
    expect(app().content.innerHTML.replaceAll("&quot;", '"')).toContain(
      `run.result.stopped {"weeks":"2"}`,
    );
  });

  it("logs a failed run's error and goes back to the setup", async () => {
    // Arrange
    const { app, el, finish, deps } = await setup();
    el("[data-ib-run='play']").fire("click");
    await flush();
    const error = new Error("broken");

    // Act
    finish({ kind: "failed", weeks: 1, error });
    await flush();
    el("[data-ib-run='back']").fire("click");
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalledWith(error);
    expect(app().content.innerHTML).toContain(`data-ib-run="play"`);
  });
});

describe("the run window after a clock jump", () => {
  it("opens with the missed weeks, and plays them as time already passed", async () => {
    // Arrange
    const { app, el, calls, deps } = await setup();
    const runWindow = createRunWindow(FakeApplication, deps);

    // Act
    runWindow.open({ weeks: 3, days: 21 });
    await flush();
    el("[data-ib-run='play']").fire("click");
    await flush();

    // Assert
    expect(calls.at(-1)?.request).toMatchObject({
      weeks: 3,
      moveClock: false,
      timePassed: true,
    });
    expect(app().content.innerHTML).not.toContain("moveClock");
  });
});

describe("the run window, again", () => {
  it("forgets the clock jump when the GM goes back to the setup", async () => {
    // Arrange: the missed weeks are played
    const { el, calls, deps, finish } = await setup();
    const runWindow = createRunWindow(FakeApplication, deps);
    runWindow.open({ weeks: 3, days: 21 });
    await flush();
    el("[data-ib-run='play']").fire("click");
    await flush();
    finish({ kind: "done", weeks: 3 });
    await flush();

    // Act: back, and a new run
    el("[data-ib-run='back']").fire("click");
    await flush();
    el("[data-ib-run='play']").fire("click");
    await flush();

    // Assert
    expect(calls.at(-1)?.request).toMatchObject({ timePassed: false });
  });

  it("leaves the running view if the run fails outright", async () => {
    // Arrange
    const { app, el, deps } = await setup();
    const failure = new Error("lost");
    const failing = createRunWindow(FakeApplication, {
      ...deps,
      runner: { ...deps.runner, run: () => Promise.reject(failure) },
    });
    failing.open();
    await flush();

    // Act
    el("[data-ib-run='play']").fire("click");
    await flush();
    await flush();

    // Assert
    expect(deps.onError).toHaveBeenCalledWith(failure);
    expect(app().content.innerHTML).toContain(`data-ib-run="back"`);
  });

  it("draws the setup again when something changes, but not a run", async () => {
    // Arrange
    const { app, character, deps } = await setup();
    vi.useFakeTimers();
    const runWindow = createRunWindow(FakeApplication, deps);
    runWindow.open();
    await vi.runAllTimersAsync();
    character.name = "Renamed";

    // Act
    runWindow.refresh();
    await vi.runAllTimersAsync();

    // Assert
    expect(app().content.innerHTML).toContain("Renamed");
    vi.useRealTimers();
  });
});
