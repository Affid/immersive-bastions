import { describe, expect, it, vi } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import { createRosterUi } from "../../src/foundry/roster-ui.ts";
import type { ApplicationBase } from "../../src/foundry/console-window.ts";
import type { RosterWindowDeps } from "../../src/foundry/roster-window.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Listener = (...args: never[]) => unknown;

class FakeApplication {
  static renders = 0;
  element = null;
  render(): Promise<this> {
    FakeApplication.renders += 1;
    return Promise.resolve(this);
  }
  _renderHTML(): Promise<unknown> {
    return Promise.resolve("");
  }
  _replaceHTML(): void {
    // Replaced by the window.
  }
}

function setup(canManage = true, base: unknown = FakeApplication) {
  FakeApplication.renders = 0;
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  const listeners = new Map<string, Listener[]>();
  const deps: RosterWindowDeps = {
    port: world.port,
    isGM: () => false,
    canManage: () => canManage,
    presence: () => PRESENT,
    gmOnline: () => true,
    userOwns: () => true,
    confirm: () => Promise.resolve(true),
    onError: vi.fn(),
  };
  const ui = createRosterUi({
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    applicationBase: () => base as ApplicationBase | undefined,
    deps,
  });
  return { world, character, ui, listeners };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createRosterUi", () => {
  it("opens a character's roster for its owner", async () => {
    const s = setup();

    expect(s.ui.open(s.character.uuid)).toBe(true);
    await flush();

    expect(FakeApplication.renders).toBe(1);
  });

  it("opens nothing for others, for a missing character, or without windows", () => {
    const stranger = setup(false);
    expect(stranger.ui.open(stranger.character.uuid)).toBe(false);
    const s = setup();
    expect(s.ui.open("Actor.missing")).toBe(false);
    const noBase = setup(true, null);
    expect(noBase.ui.open(noBase.character.uuid)).toBe(false);
  });

  it("redraws open rosters when documents change", async () => {
    // Arrange
    const s = setup();
    s.ui.install();
    s.ui.open(s.character.uuid);
    await flush();

    // Act
    for (const fn of s.listeners.get("updateItem") ?? []) fn();
    await flush();

    // Assert
    expect(FakeApplication.renders).toBe(2);
  });
});
