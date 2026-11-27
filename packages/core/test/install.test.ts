import { describe, expect, it, vi } from "vitest";
import type { FoundryHooks, FoundryModule } from "../src/foundry/globals.ts";
import { installModule } from "../src/install.ts";

type Listener = () => unknown;

/** Hooks that record `once` listeners and run them on `callAll`. */
function fakeHooks(): FoundryHooks & { fire(hook: string): void } {
  const listeners = new Map<string, Listener[]>();
  return {
    once(hook, fn) {
      listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
      return listeners.size;
    },
    callAll(hook) {
      this.fire(hook);
      return true;
    },
    fire(hook) {
      const pending = listeners.get(hook) ?? [];
      listeners.delete(hook);
      for (const fn of pending) fn();
    },
  };
}

function fakeGame(modules: Record<string, { version: string }>) {
  const mods = new Map<string, FoundryModule>(
    Object.entries(modules).map(([id, data]) => [
      id,
      { id, version: data.version },
    ]),
  );
  return {
    modules: { get: (id: string) => mods.get(id) },
    settings: { register: vi.fn(), get: vi.fn() },
  };
}

describe("installModule at init", () => {
  it("puts a frozen api with the version on the module", () => {
    // Arrange
    const game = fakeGame({ "immersive-bastions": { version: "0.1.0" } });

    // Act
    const api = installModule({ game, hooks: fakeHooks(), onError: vi.fn() });

    // Assert
    expect(game.modules.get("immersive-bastions")?.api).toBe(api);
    expect(api.version).toBe("0.1.0");
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.isFrozen(api.state)).toBe(true);
  });

  it("refuses to install when the module is missing", () => {
    expect(() =>
      installModule({
        game: fakeGame({}),
        hooks: fakeHooks(),
        onError: vi.fn(),
      }),
    ).toThrow('Module "immersive-bastions" is not installed');
  });

  it("starts in the starting phase", () => {
    const game = fakeGame({ "immersive-bastions": { version: "0.1.0" } });

    const api = installModule({ game, hooks: fakeHooks(), onError: vi.fn() });

    expect(api.state.get()).toEqual({ phase: "starting" });
  });
});

describe("installModule at ready", () => {
  it("becomes ready when Foundry is ready", () => {
    // Arrange
    const game = fakeGame({ "immersive-bastions": { version: "0.1.0" } });
    const hooks = fakeHooks();
    const api = installModule({ game, hooks, onError: vi.fn() });

    // Act
    hooks.fire("ready");

    // Assert
    expect(api.state.get()).toEqual({ phase: "ready" });
    expect(Object.isFrozen(api.state.get())).toBe(true);
  });

  it("reports an error from a ready step instead of throwing into Foundry", () => {
    // Arrange
    const game = fakeGame({ "immersive-bastions": { version: "0.1.0" } });
    const hooks = fakeHooks();
    const onError = vi.fn();
    const failure = new Error("boom");
    const api = installModule({
      game,
      hooks,
      onError,
      onReady: () => {
        throw failure;
      },
    });

    // Act
    hooks.fire("ready");

    // Assert
    expect(onError).toHaveBeenCalledWith(failure);
    expect(api.state.get()).toEqual({ phase: "failed" });
  });
});
