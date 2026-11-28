import { afterEach, describe, expect, it, vi } from "vitest";
import { liveConfirm } from "../../src/foundry/live-env.ts";
import { liveSlotTable } from "../../src/foundry/slot-table-live.ts";
import type { MakeSlotTableWindow } from "../../src/foundry/slot-table-ui.ts";
import type { SlotTableWindowDeps } from "../../src/foundry/slot-table-window.ts";
import { fakeWorld } from "../fakes.ts";

class FakeApplicationV2 {
  render(): Promise<this> {
    return Promise.resolve(this);
  }
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const subtypes = { pub: "DND5E.FACILITY.Types.Special.Pub" };

function stubFoundry() {
  const settings = {
    register: vi.fn(),
    registerMenu: vi.fn(),
    get: vi.fn(),
    set: vi.fn(() => Promise.resolve()),
  };
  vi.stubGlobal("game", { settings });
  vi.stubGlobal("foundry", {
    applications: { api: { ApplicationV2: FakeApplicationV2 } },
  });
  vi.stubGlobal("CONFIG", {
    DND5E: { facilities: { types: { special: { subtypes } } } },
  });
  return settings;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveSlotTable", () => {
  it("adds the settings button and opens the window over the running Foundry", async () => {
    // Arrange
    const settings = stubFoundry();
    const world = fakeWorld();
    const onError = vi.fn();
    const opened = vi.fn();
    const make = vi.fn<MakeSlotTableWindow>(() => ({ open: opened }));

    // Act
    const open = liveSlotTable(
      { port: world.port, isGM: () => true, onError },
      vi.fn(),
      () => Promise.resolve(make),
    );
    const accepted = open();
    await settle();

    // Assert
    expect(settings.registerMenu).toHaveBeenCalledTimes(1);
    expect(accepted).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
    const [base, deps] = make.mock.calls[0] as [unknown, SlotTableWindowDeps];
    expect(base).toBe(FakeApplicationV2);
    expect(deps.port).toBe(world.port);
    expect(deps.settings).toBe(settings);
    expect(deps.subtypes()).toBe(subtypes);
    expect(deps.confirm).toBe(liveConfirm);
    expect(deps.onError).toBe(onError);
  });

  it("opens nothing for a player", async () => {
    stubFoundry();
    const load = vi.fn();

    const open = liveSlotTable(
      { port: fakeWorld().port, isGM: () => false, onError: vi.fn() },
      vi.fn(),
      load,
    );

    expect(open()).toBe(false);
    await settle();
    expect(load).not.toHaveBeenCalled();
  });

  it("reads no facility types when dnd5e has none", () => {
    // Arrange
    stubFoundry();
    vi.stubGlobal("CONFIG", {});
    const make = vi.fn<MakeSlotTableWindow>(() => ({ open: vi.fn() }));

    // Act
    liveSlotTable(
      { port: fakeWorld().port, isGM: () => true, onError: vi.fn() },
      vi.fn(),
      () => Promise.resolve(make),
    )();

    // Assert
    return settle().then(() => {
      const deps = make.mock.calls[0]?.[1];
      expect(deps?.subtypes()).toBeUndefined();
    });
  });
});
