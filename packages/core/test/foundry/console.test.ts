import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createConsole,
  type ConsoleEnv,
  type MakeConsoleWindow,
  type MakeRunWindow,
} from "../../src/foundry/console.ts";
import {
  createConsoleWindow,
  type ConsoleDeps,
} from "../../src/foundry/console-window.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createRunWindow } from "../../src/foundry/run-window.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

class FakeApplication {
  static count = 0;
  rendered = false;
  element = null;
  constructor() {
    FakeApplication.count += 1;
  }
  render(): Promise<this> {
    this.rendered = true;
    return Promise.resolve(this);
  }
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

interface Loaders {
  readonly console?: () => Promise<MakeConsoleWindow>;
  readonly run?: () => Promise<MakeRunWindow>;
}

function setup(roles = { gm: true, enabled: true }, loaders: Loaders = {}) {
  FakeApplication.count = 0;
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const page = {
    getElementById: vi.fn(() => null),
    createElement: vi.fn(),
  };
  const load = {
    console: vi.fn(
      loaders.console ?? (() => Promise.resolve(createConsoleWindow)),
    ),
    run: vi.fn(loaders.run ?? (() => Promise.resolve(createRunWindow))),
  };
  const failed = vi.fn();
  const onError = vi.fn();
  const env: ConsoleEnv = {
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
        return 1;
      },
    },
    isGM: () => roles.gm,
    ui: {
      applicationBase: () => FakeApplication,
      document: () => page,
      bastionsEnabled: () => roles.enabled,
    },
    deps: {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      gm: memoryGmState(),
      advance: vi.fn(() => Promise.resolve(true)),
      onError,
    },
    load,
    failed,
  };
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  return { env, page, listeners, call, load, failed, onError };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the Turn Console", () => {
  it("opens one window for the GM, once its chunk has loaded", async () => {
    // Arrange
    const { env } = setup();
    const turnConsole = createConsole(env);

    // Act
    const first = turnConsole.open();
    const beforeLoad = FakeApplication.count;
    await settle();
    const second = turnConsole.open();
    await settle();

    // Assert
    expect([first, second]).toEqual([true, true]);
    expect(beforeLoad).toBe(0);
    expect(FakeApplication.count).toBe(1);
  });

  it("doesn't open for a player, and loads nothing", async () => {
    const { env, load } = setup({ gm: false, enabled: true });

    expect(createConsole(env).open()).toBe(false);
    await settle();

    expect(FakeApplication.count).toBe(0);
    expect(load.console).not.toHaveBeenCalled();
  });

  it("doesn't open before Foundry's window class is there, and loads nothing", async () => {
    const { env, load } = setup();
    const bare = {
      ...env,
      ui: { ...env.ui, applicationBase: () => undefined },
    };

    expect(createConsole(bare).open()).toBe(false);
    await settle();

    expect(load.console).not.toHaveBeenCalled();
  });

  it("opens no console for a user who stopped being a GM while it loaded", async () => {
    // Arrange
    const roles = { gm: true, enabled: true };
    const { env } = setup(roles);
    const turnConsole = createConsole(env);

    // Act
    const opened = turnConsole.open();
    roles.gm = false;
    await settle();

    // Assert
    expect(opened).toBe(true);
    expect(FakeApplication.count).toBe(0);
  });

  it("loads the console's chunk once for opens made while it loads", async () => {
    // Arrange
    const { env, load } = setup();
    const turnConsole = createConsole(env);

    // Act
    turnConsole.open();
    turnConsole.open();
    await settle();

    // Assert
    expect(load.console).toHaveBeenCalledTimes(1);
    expect(FakeApplication.count).toBe(1);
  });

  it("reports a chunk that fails to load, and tries again on the next open", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const { env, load, failed } = setup(undefined, {
      console: vi
        .fn<() => Promise<MakeConsoleWindow>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(createConsoleWindow),
    });
    const turnConsole = createConsole(env);

    // Act
    const first = turnConsole.open();
    await settle();
    turnConsole.open();
    await settle();

    // Assert
    expect(first).toBe(true);
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load.console).toHaveBeenCalledTimes(2);
    expect(FakeApplication.count).toBe(1);
  });

  it("reports an error thrown once the chunk is there as the console's own", async () => {
    // Arrange
    const error = new Error("broken window");
    const { env, failed, onError } = setup(undefined, {
      console: () =>
        Promise.resolve(() => {
          throw error;
        }),
    });

    // Act
    createConsole(env).open();
    await settle();

    // Assert
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(failed).not.toHaveBeenCalled();
  });

  it("places its button and refreshes on document and setting changes", () => {
    // Arrange
    const { env, page, listeners } = setup();

    // Act
    createConsole(env).install();

    // Assert
    expect(page.getElementById).toHaveBeenCalledWith("bastion-turn");
    for (const hook of [
      "createActor",
      "updateActor",
      "deleteActor",
      "createItem",
      "updateItem",
      "deleteItem",
      "updateSetting",
    ])
      expect(listeners.has(hook)).toBe(true);
  });

  it("puts its button in the Actors directory each time it draws, even with bastions off", async () => {
    // Arrange
    const { env, page, call } = setup({ gm: true, enabled: false });
    const appended: { click?: () => void }[] = [];
    const button = {
      setAttribute: vi.fn(),
      addEventListener: (_event: string, fn: () => void) => {
        Object.assign(button, { click: fn });
      },
    } as {
      click?: () => void;
      setAttribute: unknown;
      addEventListener: unknown;
    };
    page.createElement.mockReturnValue(button);
    const actions = {
      querySelector: () => null,
      append: (node: { click?: () => void }) => appended.push(node),
    };
    const root = { querySelector: () => actions };

    // Act
    createConsole(env).install();
    call("renderActorDirectory", {}, root);
    appended[0]?.click?.();
    await settle();

    // Assert
    expect(page.getElementById).toHaveBeenCalledWith("actors");
    expect(appended).toHaveLength(1);
    expect(FakeApplication.count).toBe(1);
  });

  it("places the button again after dnd5e's settings change", () => {
    // Arrange
    vi.useFakeTimers();
    const { env, page, call } = setup();
    createConsole(env).install();
    page.getElementById.mockClear();

    // Act
    call("updateSetting", { key: "immersive-bastions.neglect" });
    vi.runAllTimers();
    const afterOwn = page.getElementById.mock.calls.length;
    call("updateSetting", { key: "dnd5e.bastionConfiguration" });
    vi.runAllTimers();

    // Assert
    expect(afterOwn).toBe(0);
    expect(page.getElementById).toHaveBeenCalled();
  });

  it("refreshes an open console when a document changes", async () => {
    // Arrange
    const { env, call } = setup();
    const turnConsole = createConsole(env);
    turnConsole.install();
    turnConsole.open();
    await settle();
    const render = vi.spyOn(FakeApplication.prototype, "render");

    // Act
    call("updateItem", {}, {});

    // Assert
    expect(render).toHaveBeenCalled();
  });

  it("leaves an open console alone for a change it doesn't show", async () => {
    // Arrange: an NPC's hit points in combat, then a character's
    const { env, call } = setup();
    const turnConsole = createConsole(env);
    turnConsole.install();
    turnConsole.open();
    await settle();
    const render = vi.spyOn(FakeApplication.prototype, "render");

    // Act
    call("updateActor", { documentName: "Actor", type: "npc" }, {});
    const afterNpc = render.mock.calls.length;
    call("updateActor", { documentName: "Actor", type: "character" }, {});

    // Assert
    expect(afterNpc).toBe(0);
    expect(render).toHaveBeenCalled();
  });

  it("gives the console no run button without a runner", async () => {
    // Arrange
    const made: ConsoleDeps[] = [];
    const { env } = setup(undefined, {
      console: () =>
        Promise.resolve((base, deps) => {
          made.push(deps);
          return createConsoleWindow(base, deps);
        }),
    });

    // Act
    createConsole(env).open();
    await settle();

    // Assert
    expect(made).toHaveLength(1);
    expect(made[0]?.openRun).toBeUndefined();
  });
});

describe("the run window", () => {
  const DAY = 86_400;

  /** A GM page with one bastion, and a runner that may be playing. */
  async function runSetup(
    options: {
      delta?: number;
      running?: boolean;
      activeGM?: boolean;
      enabled?: boolean;
    } = {},
    loaders: Loaders = {},
  ) {
    const roles = { gm: true, enabled: options.enabled ?? true };
    const ctx = setup(roles, loaders);
    const world = fakeWorld();
    world.gm = options.activeGM ?? true;
    const { character } = characterWithFacility(world);
    await ensureStorage(world, character);
    const renders: string[] = [];
    class RunApplication extends FakeApplication {
      // Declared, not a field: a field would hide the window's own method.
      declare _renderHTML?: () => Promise<unknown>;
      override async render(): Promise<this> {
        const html = await this._renderHTML?.();
        renders.push(typeof html === "string" ? html : "");
        return this;
      }
    }
    const runError = vi.fn();
    const env: ConsoleEnv = {
      ...ctx.env,
      ui: { ...ctx.env.ui, applicationBase: () => RunApplication },
      run: {
        port: world.port,
        settings: () => DEFAULT_SETTINGS,
        gm: memoryGmState(),
        runner: {
          run: vi.fn(),
          isRunning: () => options.running ?? false,
          holdInRun: () => false,
          install: vi.fn(),
        },
        calendar: () => false,
        ask: vi.fn(),
        onError: runError,
      },
    };
    const turnConsole = createConsole(env);
    turnConsole.install();
    return { ...ctx, roles, turnConsole, renders, runError };
  }

  /** A console loader that keeps what each console window was made with. */
  function keptDeps(made: ConsoleDeps[]): () => Promise<MakeConsoleWindow> {
    return () =>
      Promise.resolve((base, deps) => {
        made.push(deps);
        return createConsoleWindow(base, deps);
      });
  }

  const jump = (call: (hook: string, ...args: unknown[]) => void): void => {
    call("updateWorldTime", 1_000_000, 21 * DAY, {}, "gm");
  };

  it("opens from the console's button once its chunk has loaded", async () => {
    // Arrange
    const made: ConsoleDeps[] = [];
    const { turnConsole, renders, load } = await runSetup(
      {},
      { console: keptDeps(made) },
    );
    turnConsole.open();
    await settle();
    // The console draws through the same fake window class.
    const consoleRenders = renders.length;

    // Act
    made[0]?.openRun?.();
    const beforeLoad = renders.length;
    await settle();

    // Assert
    const runRenders = renders.slice(consoleRenders);
    expect(beforeLoad).toBe(consoleRenders);
    expect(load.run).toHaveBeenCalledTimes(1);
    expect(runRenders).toHaveLength(1);
    expect(runRenders[0]).toContain(`value="4"`);
    expect(runRenders[0]).not.toContain("run.jump.passed");
  });

  it("opens no run window for a user who stopped being a GM while it loaded", async () => {
    // Arrange
    const { call, renders, roles } = await runSetup();

    // Act
    jump(call);
    roles.gm = false;
    await settle();

    // Assert
    expect(renders).toHaveLength(0);
  });

  it("offers to play the missed weeks after a clock jump, already filled in", async () => {
    // Arrange
    const { call, renders } = await runSetup();

    // Act
    jump(call);
    await settle();

    // Assert
    expect(renders).toHaveLength(1);
    expect(renders[0]).toContain(`value="3"`);
    expect(renders[0]).toContain(
      `run.jump.passed {"days":"21"}`.replaceAll('"', "&quot;"),
    );
  });

  it("keeps the offer's setup in step with changes", async () => {
    // Arrange
    const { call, renders } = await runSetup();
    jump(call);
    await settle();

    // Act
    call("updateItem", {}, {});
    await settle();

    // Assert
    expect(renders).toHaveLength(2);
  });

  it("loads its chunk once for jumps made while it loads", async () => {
    // Arrange
    const { call, load } = await runSetup();

    // Act
    jump(call);
    jump(call);
    await settle();

    // Assert
    expect(load.run).toHaveBeenCalledTimes(1);
    expect(FakeApplication.count).toBe(1);
  });

  it("reports a chunk that fails to load, and tries again on the next jump", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const { call, renders, load, failed } = await runSetup(
      {},
      {
        run: vi
          .fn<() => Promise<MakeRunWindow>>()
          .mockRejectedValueOnce(error)
          .mockResolvedValueOnce(createRunWindow),
      },
    );

    // Act
    jump(call);
    await settle();
    jump(call);
    await settle();

    // Assert
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load.run).toHaveBeenCalledTimes(2);
    expect(renders).toHaveLength(1);
  });

  it("reports an error thrown once the chunk is there as the run's own", async () => {
    // Arrange
    const error = new Error("broken window");
    const { call, failed, onError, runError } = await runSetup(
      {},
      {
        run: () =>
          Promise.resolve(() => {
            throw error;
          }),
      },
    );

    // Act
    jump(call);
    await settle();

    // Assert
    expect(runError).toHaveBeenCalledExactlyOnceWith(error);
    expect(onError).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it.each([
    ["shorter than a turn", { delta: 6 * DAY }],
    ["made by a run", { delta: 21 * DAY, running: true }],
    [
      "seen by another client than the active GM's",
      { delta: 21 * DAY, activeGM: false },
    ],
    ["with bastions switched off", { delta: 21 * DAY, enabled: false }],
  ])(
    "offers nothing for a clock change %s, and loads nothing",
    async (_name, options) => {
      const { call, renders, load } = await runSetup(options);

      call("updateWorldTime", 1_000_000, options.delta, {}, "gm");
      await settle();

      expect(renders).toEqual([]);
      expect(load.run).not.toHaveBeenCalled();
    },
  );
});
