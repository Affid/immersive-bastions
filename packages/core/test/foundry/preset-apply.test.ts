import { describe, expect, it, vi } from "vitest";
import { applyPresets, showPreset } from "../../src/foundry/preset-apply.ts";
import type { PresetEnv } from "../../src/foundry/preset-capture.ts";
import { regionApplied } from "../../src/foundry/preset-docs.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";
import {
  door,
  fakeBatch,
  FakeScene,
  type BatchOperation,
  tile,
} from "./preset-fakes.ts";

const FIRE = "FFFFFFFFFFFFFFFF";
const DOOR = "DDDDDDDDDDDDDDDD";
const ROOM = { x: 100, y: 100, width: 200, height: 200 };

/** Idle: fire hidden, door closed. Working: fire shown, door open. */
const presets = {
  idle: {
    capturedAt: 1,
    entries: [
      {
        tag: FIRE,
        type: "Tile",
        look: { hidden: true, alpha: 1, texture: { src: "hot.webp" } },
      },
      { tag: DOOR, type: "Wall", look: { ds: 0 } },
    ],
  },
  working: {
    capturedAt: 1,
    entries: [
      {
        tag: FIRE,
        type: "Tile",
        look: { hidden: false, alpha: 1, texture: { src: "hot.webp" } },
      },
      { tag: DOOR, type: "Wall", look: { ds: 1 } },
    ],
  },
};

function keep(id: string, facilityUuid: string, extra: object = {}) {
  const scene = new FakeScene(id);
  const region = scene.addRegion("room", ROOM, {
    facilityUuid,
    presets,
    ...extra,
  });
  const fire = scene.add("Tile", "fire", tile(FIRE, { hidden: true }));
  const entry = scene.add("Wall", "door", door(DOOR, { ds: 0 }));
  return { scene, region, fire, entry };
}

function setup(order = "craft") {
  const world = fakeWorld();
  const { facility } = characterWithFacility(world, "smithy", {
    progress: { value: 1, max: 7, order, paid: true },
  });
  world.documents.set(facility.uuid, facility);
  const a = keep("a", facility.uuid);
  const b = keep("b", facility.uuid);
  const modifyBatch = fakeBatch();
  const env: PresetEnv = {
    port: world.port,
    scenes: () => [a.scene, b.scene],
    modifyBatch,
    selected: () => [],
    onError: vi.fn(),
  };
  return { world, facility, a, b, modifyBatch, env };
}

const ops = (batch: ReturnType<typeof fakeBatch>, call = 0) =>
  (batch.mock.calls[call]?.[0] ?? []) as readonly BatchOperation[];

const allOps = (batch: ReturnType<typeof fakeBatch>) =>
  batch.mock.calls.flatMap((c) => c[0] as readonly BatchOperation[]);

describe("applyPresets", () => {
  it("shows the state's preset on every scene, a batch per scene kept out of undo", async () => {
    // Arrange: a craft running, so working:craft falls back to working
    const { a, b, modifyBatch, env } = setup();

    // Act
    const changed = await applyPresets(env);

    // Assert
    expect(changed).toBe(2);
    expect(modifyBatch).toHaveBeenCalledTimes(2);
    expect(allOps(modifyBatch).every((op) => op.isUndo === true)).toBe(true);
    for (const [call, id] of [
      [0, "a"],
      [1, "b"],
    ] as const)
      expect(
        ops(modifyBatch, call).map((op) => [op.parent.id, op.documentName]),
      ).toEqual([
        [id, "Tile"],
        [id, "Wall"],
        [id, "Region"],
      ]);
    for (const keepOf of [a, b]) {
      expect(keepOf.fire.data.hidden).toBe(false);
      expect(keepOf.entry.data.ds).toBe(1);
      expect(regionApplied(keepOf.region)).toBe("working");
    }
  });

  it("leaves what the GM changed by hand when the state changes", async () => {
    // Arrange: working opened the door; the GM locked it since
    const { facility, a, env } = setup();
    await applyPresets(env);
    a.entry.apply({ ds: 2 });

    // Act: the order finishes
    facility.system.progress = { value: 0, max: null, order: "", paid: false };
    await applyPresets(env);

    // Assert: the candles go out, the door stays locked
    expect(a.fire.data.hidden).toBe(true);
    expect(a.entry.data.ds).toBe(2);
    expect(regionApplied(a.region)).toBe("idle");
  });

  it("goes on past a scene whose batch fails, and reports the room once", async () => {
    // Arrange: Foundry only shows a notice when a batch fails
    const { a, b, modifyBatch, env } = setup();
    const failing = (operations: readonly object[]) =>
      (operations as readonly BatchOperation[])[0]?.parent === a.scene
        ? Promise.resolve([])
        : fakeBatch()(operations);
    modifyBatch.mockImplementation(failing);
    const reported = new Set<string>();

    // Act
    const changed = await applyPresets(env, reported);
    await applyPresets(env, reported);

    // Assert
    expect(changed).toBe(1);
    expect(regionApplied(b.region)).toBe("working");
    expect(regionApplied(a.region)).toBeUndefined();
    expect(env.onError).toHaveBeenCalledTimes(1);
  });

  it("reports a failing room again after it worked once", async () => {
    // Arrange
    const { facility, a, env } = setup();
    const reported = new Set<string>();
    const broken = vi.spyOn(a.region, "getFlag").mockImplementation(() => {
      throw new Error("broken");
    });
    await applyPresets(env, reported);
    broken.mockRestore();
    await applyPresets(env, reported);

    // Act: it breaks again on the next change
    vi.spyOn(a.region, "getFlag").mockImplementation(() => {
      throw new Error("broken");
    });
    facility.system.progress = { value: 0, max: null, order: "", paid: false };
    await applyPresets(env, reported);

    // Assert
    expect(env.onError).toHaveBeenCalledTimes(2);
  });

  it("leaves a room alone while it shows its state already", async () => {
    const { modifyBatch, env } = setup();
    await applyPresets(env);

    const changed = await applyPresets(env);

    // One batch per scene the first time, none the second.
    expect(changed).toBe(0);
    expect(modifyBatch).toHaveBeenCalledTimes(2);
  });

  it("follows a change of state", async () => {
    // Arrange
    const { facility, a, env } = setup();
    await applyPresets(env);

    // Act: the order finishes
    facility.system.progress = { value: 0, max: null, order: "", paid: false };
    await applyPresets(env);

    // Assert
    expect(a.fire.data.hidden).toBe(true);
    expect(regionApplied(a.region)).toBe("idle");
  });

  it("only marks the state when the placeables already look right", async () => {
    // Arrange: idle, and the room already looks idle
    const { a, modifyBatch, env } = setup("");

    // Act
    await applyPresets(env);

    // Assert
    expect(allOps(modifyBatch).filter((op) => op.parent === a.scene)).toEqual([
      expect.objectContaining({ documentName: "Region" }),
    ]);
  });

  it("skips regions without presets, or whose facility is gone", async () => {
    // Arrange
    const { world, modifyBatch, env } = setup();
    const lone = new FakeScene("c");
    lone.addRegion("bare", ROOM, {
      facilityUuid: "Actor.x.Item.gone",
      presets,
    });
    lone.addRegion("plain", ROOM, {
      facilityUuid: [...world.documents.keys()][0],
    });
    const scenes = env.scenes();

    // Act
    await applyPresets({ ...env, scenes: () => [lone] });

    // Assert
    expect(modifyBatch).not.toHaveBeenCalled();
    expect(scenes).toHaveLength(2);
  });

  it("goes on past a region that fails, and reports it once", async () => {
    // Arrange
    const { a, b, env } = setup();
    vi.spyOn(a.region, "getFlag").mockImplementation(() => {
      throw new Error("broken");
    });
    const reported = new Set<string>();

    // Act
    const changed = await applyPresets(env, reported);
    await applyPresets(env, reported);

    // Assert
    expect(changed).toBe(1);
    expect(b.fire.data.hidden).toBe(false);
    expect(env.onError).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when no room has anything to show", async () => {
    const { modifyBatch, env } = setup();

    await applyPresets({ ...env, scenes: () => [] });

    expect(modifyBatch).not.toHaveBeenCalled();
  });
});

describe("showPreset", () => {
  it("shows a chosen state in one room, whatever the room is doing", async () => {
    // Arrange: the room works, the GM previews idle
    const { a, b, env } = setup();
    a.fire.apply({ hidden: false });

    // Act
    await showPreset(a.region, a.scene, "idle", env);

    // Assert
    expect(a.fire.data.hidden).toBe(true);
    expect(regionApplied(a.region)).toBe("idle");
    expect(regionApplied(b.region)).toBeUndefined();
  });

  it("does nothing for a state without a capture", async () => {
    const { a, modifyBatch, env } = setup();

    await showPreset(a.region, a.scene, "locked", env);

    expect(modifyBatch).not.toHaveBeenCalled();
  });
});
