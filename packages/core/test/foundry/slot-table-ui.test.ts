import { describe, expect, it, vi } from "vitest";
import {
  createSlotTableUi,
  type MakeSlotTableWindow,
} from "../../src/foundry/slot-table-ui.ts";
import type { SlotTableWindowDeps } from "../../src/foundry/slot-table-window.ts";
import { fakeWorld } from "../fakes.ts";

class FakeApplication {
  readonly element = null;
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  options: {
    gm?: boolean;
    base?: boolean;
    load?: () => Promise<MakeSlotTableWindow>;
  } = {},
) {
  const world = fakeWorld();
  const deps: SlotTableWindowDeps = {
    port: world.port,
    settings: {
      register: () => undefined,
      get: () => ({}),
      set: () => Promise.resolve(),
    },
    subtypes: () => ({}),
    confirm: () => Promise.resolve(true),
    onError: vi.fn(),
  };
  const opened = vi.fn();
  const make = vi.fn<MakeSlotTableWindow>(() => ({ open: opened }));
  const load = vi.fn(options.load ?? (() => Promise.resolve(make)));
  const failed = vi.fn();
  const gm = { value: options.gm ?? true };
  const ui = createSlotTableUi({
    applicationBase: () =>
      options.base === false ? undefined : FakeApplication,
    isGM: () => gm.value,
    deps,
    load,
    failed,
  });
  return { ui, deps, make, opened, load, failed, gm };
}

describe("createSlotTableUi", () => {
  it("opens the slot table for a GM, once its chunk has loaded", async () => {
    // Arrange
    const { ui, make, opened, deps } = setup();

    // Act
    const accepted = ui.open();
    const beforeLoad = opened.mock.calls.length;
    await settle();

    // Assert
    expect(accepted).toBe(true);
    expect(beforeLoad).toBe(0);
    expect(make).toHaveBeenCalledExactlyOnceWith(FakeApplication, deps);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("refuses a player, and loads nothing", async () => {
    const { ui, load } = setup({ gm: false });

    expect(ui.open()).toBe(false);
    await settle();

    expect(load).not.toHaveBeenCalled();
  });

  it("refuses before Foundry's window class is there, and loads nothing", async () => {
    const { ui, load } = setup({ base: false });

    expect(ui.open()).toBe(false);
    await settle();

    expect(load).not.toHaveBeenCalled();
  });

  it("loads the chunk once for opens made while it loads, and keeps one window", async () => {
    // Arrange
    const { ui, load, make, opened } = setup();

    // Act
    ui.open();
    ui.open();
    await settle();
    ui.open();
    await settle();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect(make).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(3);
  });

  it("reports a chunk that fails to load, and tries again on the next open", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const make: MakeSlotTableWindow = () => ({ open: vi.fn() });
    const { ui, load, failed } = setup({
      load: vi
        .fn<() => Promise<MakeSlotTableWindow>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(make),
    });

    // Act
    const first = ui.open();
    await settle();
    ui.open();
    await settle();

    // Assert
    expect(first).toBe(true);
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("opens nothing for a user who stopped being a GM while the chunk loaded", async () => {
    // Arrange
    const { ui, gm, opened } = setup();

    // Act
    const accepted = ui.open();
    gm.value = false;
    await settle();

    // Assert
    expect(accepted).toBe(true);
    expect(opened).not.toHaveBeenCalled();
  });

  it("reports an error thrown once the chunk is there as the window's own", async () => {
    // Arrange
    const error = new Error("broken window");
    const { ui, deps, failed } = setup({
      load: () =>
        Promise.resolve(() => {
          throw error;
        }),
    });

    // Act
    ui.open();
    await settle();

    // Assert
    expect(deps.onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(failed).not.toHaveBeenCalled();
  });
});
