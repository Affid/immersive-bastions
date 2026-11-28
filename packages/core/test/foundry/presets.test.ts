import { afterEach, describe, expect, it, vi } from "vitest";
import { livePresetSource } from "../../src/foundry/live-presets.ts";
import { installPresets, presetEnv } from "../../src/foundry/presets.ts";
import { fakeWorld } from "../fakes.ts";
import { fakeBatch, FakeScene, tile } from "./preset-fakes.ts";

type Listener = (...args: never[]) => unknown;

describe("installPresets", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("guards tags on every client and applies presets on the active GM's", async () => {
    // Arrange
    vi.useFakeTimers();
    const world = fakeWorld();
    const hooks: string[] = [];
    const scenes = vi.fn(() => [new FakeScene("s")]);
    const env = presetEnv(
      world.port,
      { scenes, modifyBatch: fakeBatch(), selected: () => [] },
      vi.fn(),
    );

    // Act
    const watch = installPresets(
      {
        on: (hook: string, _fn: Listener) => {
          hooks.push(hook);
          return 1;
        },
      },
      { env, enabled: () => true },
    );
    watch.start();
    await vi.advanceTimersByTimeAsync(300);

    // Assert
    expect(hooks).toContain("preCreateTile");
    expect(hooks).toContain("updateItem");
    expect(scenes).toHaveBeenCalled();
  });
});

describe("livePresetSource", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the world's scenes and sends batches to Foundry", async () => {
    const scene = new FakeScene("s");
    const modifyBatch = vi.fn(() => Promise.resolve([]));
    vi.stubGlobal("game", { scenes: { contents: [scene] } });
    vi.stubGlobal("foundry", { documents: { modifyBatch } });
    const source = livePresetSource();

    await source.modifyBatch([{ action: "update" }]);

    expect(source.scenes()).toEqual([scene]);
    expect(modifyBatch).toHaveBeenCalledWith([{ action: "update" }]);
  });

  it("lists what the GM selected on the drawn scene, by type", () => {
    // Arrange
    const scene = new FakeScene("s");
    const smoke = scene.add("Tile", "smoke", tile(undefined));
    const lamp = scene.add("AmbientLight", "lamp", { x: 1, y: 1 });
    vi.stubGlobal("canvas", {
      ready: true,
      scene: { id: "s" },
      tiles: { controlled: [{ document: smoke }, {}] },
      lighting: { controlled: [{ document: lamp }] },
    });

    // Act
    const selected = livePresetSource().selected();

    // Assert
    expect(selected).toEqual([
      { type: "Tile", doc: smoke, sceneId: "s" },
      { type: "AmbientLight", doc: lamp, sceneId: "s" },
    ]);
  });

  it("selects nothing without a drawn canvas", () => {
    vi.stubGlobal("canvas", { ready: false, scene: { id: "s" } });

    expect(livePresetSource().selected()).toEqual([]);
  });
});
