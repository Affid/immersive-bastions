import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPresetWatch } from "../../src/foundry/preset-watch.ts";

type Listener = (...args: never[]) => unknown;
type Call = (...args: unknown[]) => unknown;

const M = "immersive-bastions";

function setup(options: { gm?: boolean; enabled?: boolean } = {}) {
  const listeners = new Map<string, Listener[]>();
  const run = vi.fn(() => Promise.resolve());
  const deps = {
    run,
    isActiveGM: () => options.gm ?? true,
    enabled: () => options.enabled ?? true,
    onError: vi.fn(),
  };
  const watch = installPresetWatch(
    {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    deps,
  );
  const fire = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) (fn as Call)(...args);
  };
  return { watch, run, deps, fire };
}

const facility = { type: "facility" };

describe("installPresetWatch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies once after a burst of room changes settles", async () => {
    // Arrange
    const { run, fire } = setup();

    // Act
    fire("updateItem", facility, { system: { progress: { value: 2 } } });
    fire("updateItem", facility, { system: { disabled: true } });
    await vi.advanceTimersByTimeAsync(300);

    // Assert
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("applies at most once a second", async () => {
    const { run, fire } = setup();
    fire("updateItem", facility, { system: { progress: { value: 2 } } });
    await vi.advanceTimersByTimeAsync(300);

    fire("updateItem", facility, { system: { progress: { value: 3 } } });
    await vi.advanceTimersByTimeAsync(300);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(800);

    expect(run).toHaveBeenCalledTimes(2);
  });

  it("reacts to the changes that alter a room's state", async () => {
    const { run, fire } = setup();
    const cases: [string, ...unknown[]][] = [
      ["updateItem", facility, { system: { hirelings: { value: [] } } }],
      ["updateItem", facility, { system: { building: { built: true } } }],
      ["createItem", facility],
      ["deleteItem", facility],
      ["updateActor", {}, { flags: { [M]: { ledger: {} } } }],
      ["createRegion"],
      ["updateRegion", {}, { flags: { [M]: { facilityUuid: "x" } } }],
      ["createScene"],
      ["updateSetting", { key: `${M}.applyPresets` }],
      ["updateActor", {}, { flags: { [M]: { orderHolds: {} } } }],
      ["updateActor", {}, { flags: { [M]: { lockedResults: {} } } }],
      ["userConnected", {}],
    ];

    for (const [hook, ...args] of cases) {
      fire(hook, ...args);
      await vi.advanceTimersByTimeAsync(1100);
    }

    expect(run).toHaveBeenCalledTimes(cases.length);
  });

  it("ignores changes that don't alter a room's state, its own included", async () => {
    const { run, fire } = setup();

    fire("updateItem", { type: "weapon" }, { name: "x" });
    fire("updateItem", facility, { system: { description: "x" } });
    fire("updateActor", {}, { system: { currency: {} } });
    fire("updateActor", {}, { flags: { [M]: { schemaVersion: 2 } } });
    fire("updateRegion", {}, { flags: { [M]: { presetApplied: "idle" } } });
    fire("updateSetting", { key: "core.other" });
    await vi.advanceTimersByTimeAsync(2000);

    expect(run).not.toHaveBeenCalled();
  });

  it("runs only on the active GM's client, while the setting is on", async () => {
    const player = setup({ gm: false });
    const off = setup({ enabled: false });

    player.watch.start();
    off.watch.start();
    player.fire("createItem", facility);
    off.fire("createItem", facility);
    await vi.advanceTimersByTimeAsync(2000);

    expect(player.run).not.toHaveBeenCalled();
    expect(off.run).not.toHaveBeenCalled();
  });

  it("applies once at start", async () => {
    const { watch, run } = setup();

    watch.start();
    await vi.advanceTimersByTimeAsync(300);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("reports a failed run and keeps watching", async () => {
    // Arrange
    const { run, deps, fire } = setup();
    run.mockRejectedValueOnce(new Error("server said no"));

    // Act
    fire("createItem", facility);
    await vi.advanceTimersByTimeAsync(300);
    fire("createItem", facility);
    await vi.advanceTimersByTimeAsync(1100);

    // Assert
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("runs again after a run that a change interrupted", async () => {
    // Arrange: a slow run
    const { run, fire } = setup();
    let finish: () => void = () => undefined;
    run.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    fire("createItem", facility);
    await vi.advanceTimersByTimeAsync(300);

    // Act: a change while it runs
    fire("createItem", facility);
    await vi.advanceTimersByTimeAsync(2000);
    expect(run).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(2000);

    // Assert
    expect(run).toHaveBeenCalledTimes(2);
  });
});
