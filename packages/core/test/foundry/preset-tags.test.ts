import { describe, expect, it, vi } from "vitest";
import { installTagGuard } from "../../src/foundry/preset-tags.ts";
import { door, FakeScene, M, tile } from "./preset-fakes.ts";

type Listener = (...args: never[]) => unknown;
type Call = (...args: unknown[]) => unknown;

const TAG_A = "AAAAAAAAAAAAAAAA";

function guard() {
  const listeners = new Map<string, Listener>();
  installTagGuard({
    on: (hook: string, fn: Listener) => {
      listeners.set(hook, fn);
      return 1;
    },
  });
  const create = (type: string, scene: FakeScene, data: object) => {
    const doc = { id: "new", parent: scene, updateSource: vi.fn() };
    (listeners.get(`preCreate${type}`) as Call | undefined)?.(
      doc,
      data,
      {},
      "gm1",
    );
    return doc;
  };
  return { listeners, create };
}

describe("installTagGuard", () => {
  it("watches the creation of every placeable type presets use", () => {
    expect([...guard().listeners.keys()]).toEqual([
      "preCreateTile",
      "preCreateAmbientLight",
      "preCreateAmbientSound",
      "preCreateWall",
      "preCreateDrawing",
    ]);
  });

  it("takes the tag off a pasted copy whose tag the scene already has", () => {
    // Arrange
    const scene = new FakeScene("s");
    scene.add("Tile", "original", tile(TAG_A));

    // Act
    const pasted = guard().create("Tile", scene, tile(TAG_A));

    // Assert
    expect(pasted.updateSource).toHaveBeenCalledWith({
      [`flags.${M}.tag`]: null,
    });
  });

  it("takes the tag off a copy that still carries the original's id", () => {
    // Arrange: a copy made from the original's data, id and all
    const scene = new FakeScene("s");
    scene.add("Tile", "original", tile(TAG_A));
    const listeners = guard().listeners;
    const copy = { id: "original", parent: scene, updateSource: vi.fn() };

    // Act
    (listeners.get("preCreateTile") as Call | undefined)?.(
      copy,
      tile(TAG_A),
      {},
      "gm1",
    );

    // Assert
    expect(copy.updateSource).toHaveBeenCalledWith({
      [`flags.${M}.tag`]: null,
    });
  });

  it("keeps a tag no other placeable on the scene has", () => {
    // Arrange: undoing a delete brings the tag back, with the original gone
    const scene = new FakeScene("s");
    scene.add("Tile", "other", tile("BBBBBBBBBBBBBBBB"));

    // Act
    const restored = guard().create("Tile", scene, tile(TAG_A));

    // Assert
    expect(restored.updateSource).not.toHaveBeenCalled();
  });

  it("compares only placeables of the same type", () => {
    const scene = new FakeScene("s");
    scene.add("Tile", "t", tile(TAG_A));

    const created = guard().create("Wall", scene, door(TAG_A));

    expect(created.updateSource).not.toHaveBeenCalled();
  });

  it("leaves placeables without a tag, or outside a scene, alone", () => {
    const scene = new FakeScene("s");
    scene.add("Tile", "t", tile(TAG_A));
    const { listeners, create } = guard();

    expect(
      create("Tile", scene, tile(undefined)).updateSource,
    ).not.toHaveBeenCalled();
    const loose = { id: "x", parent: null, updateSource: vi.fn() };
    (listeners.get("preCreateTile") as Call | undefined)?.(
      loose,
      tile(TAG_A),
      {},
      "gm1",
    );
    expect(loose.updateSource).not.toHaveBeenCalled();
  });
});
