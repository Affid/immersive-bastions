import { describe, expect, it } from "vitest";
import {
  boundRegions,
  linkedRegions,
  placedOn,
  regionApplied,
  regionPresets,
  roomCandidates,
  tagOf,
} from "../../src/foundry/preset-docs.ts";
import { door, FakeScene, M, tile } from "./preset-fakes.ts";

const TAG_A = "AAAAAAAAAAAAAAAA";
const TAG_B = "BBBBBBBBBBBBBBBB";
const ROOM = { x: 100, y: 100, width: 200, height: 200 };
const isPlayer = (userId: string): boolean => userId === "player1";

describe("tagOf", () => {
  it("reads a placeable's tag, and nothing that isn't one", () => {
    const scene = new FakeScene("s");

    expect(tagOf(scene.add("Tile", "t1", tile(TAG_A)))).toBe(TAG_A);
    expect(tagOf(scene.add("Tile", "t2", tile("short")))).toBeUndefined();
    expect(tagOf(scene.add("Tile", "t3", tile(undefined)))).toBeUndefined();
  });
});

describe("placedOn", () => {
  it("lists the scene's tagged placeables with their looks", () => {
    // Arrange
    const scene = new FakeScene("s");
    scene.add("Tile", "t1", tile(TAG_A, { hidden: true }));
    scene.add("Tile", "t2", tile(undefined));
    scene.add("Wall", "w1", door(TAG_B, { ds: 2 }));

    // Act
    const placed = placedOn(scene, isPlayer);

    // Assert
    expect(placed).toEqual([
      {
        id: "t1",
        type: "Tile",
        tag: TAG_A,
        look: { hidden: true, alpha: 1, texture: { src: "hot.webp" } },
      },
      { id: "w1", type: "Wall", tag: TAG_B, look: { ds: 2 } },
    ]);
  });
});

describe("roomCandidates", () => {
  it("takes what lies inside the region, and only doors among walls", () => {
    // Arrange
    const scene = new FakeScene("s");
    const region = scene.addRegion("r", ROOM);
    scene.add("Tile", "in", tile(TAG_A));
    scene.add("Tile", "out", tile(undefined, { x: 900, y: 900 }));
    scene.add("Wall", "door", door(undefined));
    scene.add("Wall", "wall", door(undefined, { door: 0 }));
    scene.add("AmbientLight", "light", {
      x: 200,
      y: 200,
      hidden: false,
      levels: [],
      config: {
        bright: 5,
        dim: 10,
        color: null,
        alpha: 0.5,
        animation: { type: null, speed: 5, intensity: 5 },
      },
    });

    // Act
    const found = roomCandidates(region, scene, [], isPlayer);

    // Assert
    expect(found.map((c) => [c.type, c.doc.id, c.tag])).toEqual([
      ["Tile", "in", TAG_A],
      ["AmbientLight", "light", undefined],
      ["Wall", "door", undefined],
    ]);
  });

  it("leaves out placeables on another level of the room", () => {
    const scene = new FakeScene("s");
    const region = scene.addRegion("r", ROOM, {}, ["ground"]);
    scene.add("Tile", "ground", tile(undefined, { levels: ["ground"] }));
    scene.add("Tile", "upstairs", tile(undefined, { levels: ["upper"] }));
    scene.add("Tile", "everywhere", tile(undefined, { levels: [] }));

    expect(
      roomCandidates(region, scene, [], isPlayer).map((c) => c.doc.id),
    ).toEqual(["ground", "everywhere"]);
  });

  it("adds what the GM selected on the same scene, once each", () => {
    // Arrange
    const scene = new FakeScene("s");
    const region = scene.addRegion("r", ROOM);
    const inside = scene.add("Tile", "in", tile(undefined));
    const smoke = scene.add("Tile", "smoke", tile(undefined, { x: 900 }));
    const plainWall = scene.add("Wall", "wall", door(undefined, { door: 0 }));
    const elsewhere = new FakeScene("other").add("Tile", "x", tile(undefined));

    // Act
    const found = roomCandidates(
      region,
      scene,
      [
        { type: "Tile", doc: inside, sceneId: "s" },
        { type: "Tile", doc: smoke, sceneId: "s" },
        { type: "Wall", doc: plainWall, sceneId: "s" },
        { type: "Tile", doc: elsewhere, sceneId: "other" },
      ],
      isPlayer,
    );

    // Assert
    expect(found.map((c) => c.doc.id)).toEqual(["in", "smoke"]);
  });

  it("leaves out drawings a player made, tagged or not", () => {
    // Arrange: players may draw, and may tag their own drawings
    const scene = new FakeScene("s");
    const region = scene.addRegion("r", ROOM);
    const drawing = (author: string, tag?: string) => ({
      x: 150,
      y: 150,
      shape: { width: 20, height: 20 },
      hidden: false,
      text: "x",
      author,
      levels: [],
      flags: tag ? { [M]: { tag } } : {},
    });
    scene.add("Drawing", "gm", drawing("gm1"));
    scene.add("Drawing", "mine", drawing("player1", TAG_A));

    // Act and assert
    expect(
      roomCandidates(region, scene, [], isPlayer).map((c) => c.doc.id),
    ).toEqual(["gm"]);
    expect(placedOn(scene, isPlayer)).toEqual([]);
  });

  it("skips placeables whose data can't be read as a look", () => {
    const scene = new FakeScene("s");
    const region = scene.addRegion("r", ROOM);
    scene.add("Tile", "broken", tile(undefined, { alpha: 7 }));

    expect(roomCandidates(region, scene, [], isPlayer)).toEqual([]);
  });

  it("finds nothing inside a region without a shape", () => {
    const scene = new FakeScene("s");
    const region = Object.assign(scene.addRegion("r", ROOM), {
      polygonTree: null,
    });
    scene.add("Tile", "in", tile(undefined));

    expect(roomCandidates(region, scene, [], isPlayer)).toEqual([]);
  });
});

describe("region flags", () => {
  it("reads a region's presets, applied state and binding", () => {
    // Arrange
    const scene = new FakeScene("s");
    const bound = scene.addRegion("r", ROOM, {
      facilityUuid: "Actor.a.Item.f",
      presetApplied: "idle",
      presets: {
        idle: {
          capturedAt: 1,
          entries: [{ tag: TAG_A, type: "Wall", look: { ds: 1 } }],
        },
      },
    });
    scene.addRegion("plain", ROOM);

    // Act and assert
    expect(regionApplied(bound)).toBe("idle");
    expect(regionPresets(bound).presets.idle?.entries[TAG_A]).toEqual({
      type: "Wall",
      look: { ds: 1 },
    });
    expect(boundRegions(scene)).toEqual([bound]);
    expect(bound.getFlag(M, "facilityUuid")).toBe("Actor.a.Item.f");
  });
});

describe("linkedRegions", () => {
  it("lists the regions linked to a facility, on every scene, with the scene's name", () => {
    const keep = new FakeScene("keep");
    const tower = new FakeScene("tower");
    const study = keep.addRegion("study", ROOM, {
      facilityUuid: "Actor.a.Item.f",
    });
    keep.addRegion("hall", ROOM, { facilityUuid: "Actor.a.Item.g" });
    const top = tower.addRegion("top", ROOM, {
      facilityUuid: "Actor.a.Item.f",
    });

    expect(linkedRegions([keep, tower], "Actor.a.Item.f")).toEqual([
      { uuid: study.uuid, scene: "keep" },
      { uuid: top.uuid, scene: "tower" },
    ]);
  });
});
