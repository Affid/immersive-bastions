import { describe, expect, it, vi } from "vitest";
import {
  createPresetsUi,
  type MakePresetsWindows,
} from "../../src/foundry/presets-ui.ts";
import {
  createPresetsWindows,
  type PresetsWindowDeps,
} from "../../src/foundry/presets-window.ts";
import { fakeWorld } from "../fakes.ts";
import { fakeBatch, FakeScene } from "./preset-fakes.ts";

type Listener = (...args: never[]) => unknown;
type Call = (...args: unknown[]) => unknown;

class FakeApplication {
  static instances: FakeApplication[] = [];
  element = null;
  renders = 0;
  closed = 0;
  constructor() {
    FakeApplication.instances.push(this);
  }
  render(): Promise<this> {
    this.renders += 1;
    return Promise.resolve(this);
  }
  close(): Promise<this> {
    this.closed += 1;
    return Promise.resolve(this);
  }
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  options: {
    gm?: boolean;
    base?: boolean;
    load?: () => Promise<MakePresetsWindows>;
  } = {},
) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const scene = new FakeScene("s");
  const region = Object.assign(
    scene.addRegion("r", { x: 0, y: 0, width: 10, height: 10 }),
    { documentName: "Region", parent: scene },
  );
  world.documents.set(region.uuid, region);
  world.documents.set("Actor.a", { documentName: "Actor" });
  world.documents.set("Scene.x.Region.orphan", {
    documentName: "Region",
    parent: null,
  });
  const listeners = new Map<string, Listener[]>();
  const onError = vi.fn();
  const deps: PresetsWindowDeps = {
    env: {
      port: world.port,
      scenes: () => [scene],
      modifyBatch: fakeBatch(),
      selected: () => [],
      onError,
    },
    automatic: () => true,
    confirm: vi.fn(() => Promise.resolve(true)),
  };
  const load = vi.fn(
    options.load ?? (() => Promise.resolve(createPresetsWindows)),
  );
  const failed = vi.fn();
  const ui = createPresetsUi({
    hooks: {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    applicationBase: () =>
      options.base === false ? undefined : FakeApplication,
    isGM: () => options.gm ?? true,
    deps,
    load,
    failed,
  });
  ui.install();
  const fire = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) (fn as Call)(...args);
  };
  return { ui, world, region, fire, listeners, load, failed, onError };
}

describe("createPresetsUi", () => {
  it("opens a room's presets for a GM, once the window's chunk has loaded", async () => {
    // Arrange
    const { ui, region } = setup();

    // Act
    const opened = ui.open(region.uuid);
    const beforeLoad = FakeApplication.instances.length;
    await settle();

    // Assert
    expect(opened).toBe(true);
    expect(beforeLoad).toBe(0);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("refuses players, and uuids that aren't regions on a scene, without loading", async () => {
    const player = setup({ gm: false });
    expect(player.ui.open(player.region.uuid)).toBe(false);
    const { ui, load } = setup();
    expect(ui.open("Actor.a")).toBe(false);
    expect(ui.open("Scene.s.Region.none")).toBe(false);
    expect(ui.open("Scene.x.Region.orphan")).toBe(false);
    await settle();
    expect(player.load).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("refuses before Foundry's window class is there, without loading", async () => {
    const { ui, region, load } = setup({ base: false });

    expect(ui.open(region.uuid)).toBe(false);
    await settle();

    expect(load).not.toHaveBeenCalled();
  });

  it("loads the window's chunk once for opens made while it loads", async () => {
    // Arrange
    const { ui, region, load } = setup();

    // Act
    ui.open(region.uuid);
    ui.open(region.uuid);
    await settle();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("reports a chunk that fails to load, and tries again on the next open", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const { ui, region, load, failed } = setup({
      load: vi
        .fn<() => Promise<MakePresetsWindows>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(createPresetsWindows),
    });

    // Act
    const first = ui.open(region.uuid);
    await settle();
    ui.open(region.uuid);
    await settle();

    // Assert
    expect(first).toBe(true);
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load).toHaveBeenCalledTimes(2);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("reports an error thrown once the chunk is there as the presets' own", async () => {
    // Arrange
    const error = new Error("broken window");
    const { ui, region, failed, onError } = setup({
      load: () =>
        Promise.resolve(() => {
          throw error;
        }),
    });

    // Act
    ui.open(region.uuid);
    await settle();

    // Assert
    expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(failed).not.toHaveBeenCalled();
  });

  it("opens nothing for a user who stopped being a GM while the chunk loaded", async () => {
    // Arrange
    const options = { gm: true };
    const { ui, region } = setup(options);

    // Act
    const opened = ui.open(region.uuid);
    options.gm = false;
    await settle();

    // Assert
    expect(opened).toBe(true);
    expect(FakeApplication.instances).toHaveLength(0);
  });

  it("opens nothing for a room deleted while the chunk loaded", async () => {
    // Arrange
    const { ui, world, region } = setup();

    // Act
    ui.open(region.uuid);
    world.documents.delete(region.uuid);
    await settle();

    // Assert
    expect(FakeApplication.instances).toHaveLength(0);
  });

  it("draws open windows again as the room changes", async () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);
    await settle();

    fire("deleteTile");
    await settle();

    expect(FakeApplication.instances[0]?.renders).toBe(2);
  });

  it("closes a room's window when its region is deleted", async () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);
    await settle();

    fire("deleteRegion", region);

    expect(FakeApplication.instances[0]?.closed).toBe(1);
  });

  it("closes a deleted scene's windows", async () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);
    await settle();

    fire("deleteScene", { id: "s" });

    expect(FakeApplication.instances[0]?.closed).toBe(1);
  });

  it("listens before any window is open without failing", () => {
    const { fire, listeners } = setup();

    fire("deleteRegion", { uuid: "x" });
    fire("deleteScene", { id: "x" });
    fire("updateRegion");

    expect(listeners.has("createWall")).toBe(true);
  });
});
