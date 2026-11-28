import { describe, expect, it, vi } from "vitest";
import { createPresetsUi } from "../../src/foundry/presets-ui.ts";
import type { PresetsWindowDeps } from "../../src/foundry/presets-window.ts";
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

function setup(gm = true) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const scene = new FakeScene("s");
  const region = Object.assign(
    scene.addRegion("r", { x: 0, y: 0, width: 10, height: 10 }),
    { documentName: "Region", parent: scene },
  );
  world.documents.set(region.uuid, region);
  world.documents.set("Actor.a", { documentName: "Actor" });
  const listeners = new Map<string, Listener[]>();
  const deps: PresetsWindowDeps = {
    env: {
      port: world.port,
      scenes: () => [scene],
      modifyBatch: fakeBatch(),
      selected: () => [],
      onError: vi.fn(),
    },
    automatic: () => true,
    confirm: vi.fn(() => Promise.resolve(true)),
  };
  const ui = createPresetsUi({
    hooks: {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    applicationBase: () => FakeApplication,
    isGM: () => gm,
    deps,
  });
  ui.install();
  const fire = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) (fn as Call)(...args);
  };
  return { ui, region, fire, listeners };
}

describe("createPresetsUi", () => {
  it("opens a room's presets for a GM", () => {
    const { ui, region } = setup();

    expect(ui.open(region.uuid)).toBe(true);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("refuses players, and uuids that aren't regions on a scene", () => {
    expect(setup(false).ui.open("Scene.s.Region.r")).toBe(false);
    const { ui } = setup();
    expect(ui.open("Actor.a")).toBe(false);
    expect(ui.open("Scene.s.Region.none")).toBe(false);
  });

  it("draws open windows again as the room changes", async () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);

    fire("deleteTile");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(FakeApplication.instances[0]?.renders).toBe(2);
  });

  it("closes a room's window when its region is deleted", () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);

    fire("deleteRegion", region);

    expect(FakeApplication.instances[0]?.closed).toBe(1);
  });

  it("closes a deleted scene's windows", () => {
    const { ui, region, fire } = setup();
    ui.open(region.uuid);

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
