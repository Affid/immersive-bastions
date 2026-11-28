import { describe, expect, it, vi } from "vitest";
import {
  captureState,
  clearState,
  forgetMissing,
  type PresetEnv,
} from "../../src/foundry/preset-capture.ts";
import { MAX_ENTRIES } from "../../src/domain/presets.ts";
import { regionPresets, tagOf } from "../../src/foundry/preset-docs.ts";
import type { SelectedPlaceable } from "../../src/foundry/preset-docs.ts";
import { fakeWorld } from "../fakes.ts";
import {
  door,
  fakeBatch,
  FakeScene,
  type BatchOperation,
  tile,
} from "./preset-fakes.ts";

const TAG_B = "BBBBBBBBBBBBBBBB";
const ROOM = { x: 100, y: 100, width: 200, height: 200 };

function setup() {
  const selection: SelectedPlaceable[] = [];
  const world = fakeWorld();
  let next = 0;
  const port = {
    ...world.port,
    randomId: () => `N${String(++next).padStart(15, "0")}`,
  };
  const scene = new FakeScene("s");
  const region = scene.addRegion("r", ROOM, { facilityUuid: "Actor.a.Item.f" });
  const modifyBatch = fakeBatch();
  const env: PresetEnv = {
    port,
    scenes: () => [scene],
    modifyBatch,
    selected: () => selection,
    onError: vi.fn(),
  };
  return { world, scene, region, modifyBatch, env, selection };
}

const ops = (batch: ReturnType<typeof fakeBatch>, call = 0) =>
  (batch.mock.calls[call]?.[0] ?? []) as readonly BatchOperation[];

describe("captureState", () => {
  it("tags what is untagged and stores the room's looks, in one batch kept out of undo", async () => {
    // Arrange
    const { world, scene, region, modifyBatch, env } = setup();
    world.time = 77;
    const forge = scene.add("Tile", "forge", tile(undefined, { hidden: true }));
    scene.add("Wall", "door", door(TAG_B, { ds: 1 }));

    // Act
    const { summary, saved, skipped } = await captureState(
      region,
      scene,
      "working",
      env,
    );

    // Assert
    expect(saved).toBe(true);
    expect(skipped).toBe(0);
    expect(modifyBatch).toHaveBeenCalledTimes(1);
    expect(ops(modifyBatch).every((op) => op.isUndo === true)).toBe(true);
    expect(ops(modifyBatch).map((op) => op.documentName)).toEqual([
      "Tile",
      "Region",
    ]);
    expect(tagOf(forge)).toBe("N000000000000001");
    const stored = regionPresets(region).presets.working;
    expect(stored?.capturedAt).toBe(77);
    expect(stored?.entries).toEqual({
      N000000000000001: {
        type: "Tile",
        look: { hidden: true, alpha: 1, texture: { src: "hot.webp" } },
      },
      [TAG_B]: { type: "Wall", look: { ds: 1 } },
    });
    expect(summary).toEqual({
      counts: { Tile: 1, Wall: 1 },
      missing: 0,
      duplicates: 0,
    });
  });

  it("replaces an earlier capture of the same state", async () => {
    // Arrange
    const { scene, region, env } = setup();
    scene.add("Wall", "door", door(TAG_B));
    await captureState(region, scene, "idle", env);
    scene.walls.contents.length = 0;
    scene.add("Tile", "t", tile(undefined));

    // Act
    await captureState(region, scene, "idle", env);

    // Assert
    expect(
      Object.values(regionPresets(region).presets.idle?.entries ?? {}),
    ).toEqual([expect.objectContaining({ type: "Tile" })]);
  });

  it("takes the GM's selection on the scene too", async () => {
    // Arrange: smoke over the roof, outside the room
    const { scene, region, env, selection } = setup();
    const smoke = scene.add("Tile", "smoke", tile(undefined, { x: 900 }));
    selection.push({ type: "Tile", doc: smoke, sceneId: "s" });

    // Act
    const { summary } = await captureState(region, scene, "idle", env);

    // Assert
    expect(summary.counts).toEqual({ Tile: 1 });
  });
});

describe("captureState's limits and checks", () => {
  it("tags and records at most the limit, and tells how many were left out", async () => {
    // Arrange
    const { scene, region, modifyBatch, env } = setup();
    for (let i = 0; i < MAX_ENTRIES + 5; i += 1)
      scene.add("Wall", `w${String(i)}`, door(undefined));

    // Act
    const { summary, skipped } = await captureState(region, scene, "idle", env);

    // Assert
    expect(skipped).toBe(5);
    expect(summary.counts).toEqual({ Wall: MAX_ENTRIES });
    const tagged = ops(modifyBatch).find((op) => op.documentName === "Wall");
    expect(tagged?.updates).toHaveLength(MAX_ENTRIES);
  });

  it("says when the capture wasn't saved", async () => {
    // Arrange: Foundry only shows a notice when a batch fails
    const { scene, region, env } = setup();
    scene.add("Wall", "door", door(TAG_B));

    // Act
    const { saved } = await captureState(region, scene, "idle", {
      ...env,
      modifyBatch: vi.fn(() => Promise.resolve([])),
    });

    // Assert
    expect(saved).toBe(false);
  });
});

describe("clearState", () => {
  it("removes one state's capture and keeps the others", async () => {
    const { scene, region, env } = setup();
    scene.add("Wall", "door", door(TAG_B));
    await captureState(region, scene, "idle", env);
    await captureState(region, scene, "working", env);

    await clearState(region, scene, "idle", env);

    expect(Object.keys(regionPresets(region).presets)).toEqual(["working"]);
  });
});

describe("forgetMissing", () => {
  it("drops the entries whose placeables are gone", async () => {
    // Arrange
    const { scene, region, env } = setup();
    scene.add("Wall", "door", door(TAG_B));
    scene.add("Tile", "t", tile(undefined));
    await captureState(region, scene, "idle", env);
    scene.walls.contents.length = 0;

    // Act
    await forgetMissing(region, scene, "idle", env);

    // Assert
    expect(
      Object.values(regionPresets(region).presets.idle?.entries ?? {}).map(
        (e) => e.type,
      ),
    ).toEqual(["Tile"]);
  });

  it("does nothing for a state without a capture", async () => {
    const { scene, region, modifyBatch, env } = setup();

    await forgetMissing(region, scene, "idle", env);

    expect(modifyBatch).not.toHaveBeenCalled();
  });
});
