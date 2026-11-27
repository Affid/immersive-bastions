import { afterEach, describe, expect, it, vi } from "vitest";
import { createConsole, type ConsoleEnv } from "../../src/foundry/console.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { fakeWorld } from "../fakes.ts";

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

function setup(roles = { gm: true, enabled: true }) {
  FakeApplication.count = 0;
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const page = {
    getElementById: vi.fn(() => null),
    createElement: vi.fn(),
  };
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
      onError: vi.fn(),
    },
  };
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  return { env, page, listeners, call };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the Turn Console", () => {
  it("opens one window for the GM, created on first use", () => {
    // Arrange
    const { env } = setup();
    const turnConsole = createConsole(env);

    // Act
    const first = turnConsole.open();
    const second = turnConsole.open();

    // Assert
    expect([first, second]).toEqual([true, true]);
    expect(FakeApplication.count).toBe(1);
  });

  it("doesn't open for a player", () => {
    const { env } = setup({ gm: false, enabled: true });

    expect(createConsole(env).open()).toBe(false);
    expect(FakeApplication.count).toBe(0);
  });

  it("doesn't open before Foundry's window class is there", () => {
    const { env } = setup();
    const bare = {
      ...env,
      ui: { ...env.ui, applicationBase: () => undefined },
    };

    expect(createConsole(bare).open()).toBe(false);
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
    await Promise.resolve();
    const render = vi.spyOn(FakeApplication.prototype, "render");

    // Act
    call("updateItem", {}, {});

    // Assert
    expect(render).toHaveBeenCalled();
  });
});
