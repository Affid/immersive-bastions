import { describe, expect, it } from "vitest";
import {
  bannerWords,
  current,
  drawQueue,
  endWords,
  markDrawn,
  markSkipped,
  placeWords,
  undrawn,
  undrawnWords,
} from "../../src/domain/draw-rooms.ts";

const SMITHY = { uuid: "Actor.a.Item.s", name: "Smithy" };
const LIBRARY = { uuid: "Actor.a.Item.l", name: "Library" };
const BEDROOM = { uuid: "Actor.a.Item.b", name: "Bedroom" };

describe("undrawn", () => {
  it("keeps the facilities with no room on the scene, in their order", () => {
    // Arrange
    const bound = new Set([LIBRARY.uuid, "Actor.z.Item.x"]);

    // Act
    const left = undrawn([SMITHY, LIBRARY, BEDROOM], bound);

    // Assert
    expect(left).toEqual([SMITHY, BEDROOM]);
  });
});

describe("undrawnWords", () => {
  it("counts the facilities not drawn yet of all of them", () => {
    expect(undrawnWords("Keep", 4, 7)).toEqual({
      key: "undrawn",
      data: { scene: "Keep", count: "4", total: "7" },
    });
  });

  it("says one facility isn't drawn yet", () => {
    expect(undrawnWords("Keep", 1, 7)).toEqual({
      key: "undrawnOne",
      data: { scene: "Keep", total: "7" },
    });
  });

  it("says every facility is drawn when none is left", () => {
    expect(undrawnWords("Keep", 0, 7)).toEqual({
      key: "allDrawn",
      data: { scene: "Keep" },
    });
  });
});

describe("placeWords", () => {
  it("names the scenes a facility is drawn on, each once", () => {
    // Act
    const words = placeWords(["Keep", "Cellar", "Keep"], {
      name: "Keep",
      here: true,
    });

    // Assert
    expect(words).toEqual({
      key: "place.on",
      data: { scenes: "Keep, Cellar" },
    });
  });

  it("says a facility isn't on the viewed scene yet", () => {
    expect(placeWords([], { name: "Keep", here: false })).toEqual({
      key: "place.notHere",
      data: { scene: "Keep" },
    });
  });

  it("names the other scenes when it isn't on the viewed one", () => {
    expect(placeWords(["Cellar"], { name: "Keep", here: false })).toEqual({
      key: "place.elsewhere",
      data: { scenes: "Cellar", scene: "Keep" },
    });
  });

  it("names the scenes when no scene is viewed", () => {
    expect(placeWords(["Cellar"], undefined)).toEqual({
      key: "place.on",
      data: { scenes: "Cellar" },
    });
  });

  it("says it isn't drawn anywhere when no scene is viewed", () => {
    expect(placeWords([], undefined)).toEqual({
      key: "place.none",
      data: {},
    });
  });
});

describe("the drawing queue", () => {
  it("starts at the first facility, counting from one", () => {
    // Act
    const queue = drawQueue("Keep", [SMITHY, LIBRARY]);

    // Assert
    expect(current(queue)).toEqual(SMITHY);
    expect(bannerWords(queue)).toEqual({
      name: "Smithy",
      at: "1",
      total: "2",
    });
  });

  it("moves on after a room is drawn or a facility skipped", () => {
    // Arrange
    const queue = drawQueue("Keep", [SMITHY, LIBRARY, BEDROOM]);

    // Act
    const next = markSkipped(markDrawn(queue));

    // Assert
    expect(current(next)).toEqual(BEDROOM);
    expect(bannerWords(next)).toEqual({
      name: "Bedroom",
      at: "3",
      total: "3",
    });
    expect(next.drawn).toEqual(["Smithy"]);
    expect(next.skipped).toEqual(["Library"]);
    expect(queue.drawn).toEqual([]);
  });

  it("has nothing left once every facility is done", () => {
    // Act
    const done = markDrawn(markDrawn(drawQueue("Keep", [SMITHY, LIBRARY])));

    // Assert
    expect(current(done)).toBeUndefined();
    expect(bannerWords(done)).toBeUndefined();
    expect(markDrawn(done)).toBe(done);
    expect(markSkipped(done)).toBe(done);
  });
});

describe("endWords", () => {
  it("names the rooms drawn and the facilities skipped", () => {
    // Arrange
    const queue = drawQueue("Keep", [LIBRARY, SMITHY, BEDROOM]);
    const done = markSkipped(markDrawn(markDrawn(queue)));

    // Act
    const words = endWords(done);

    // Assert
    expect(words).toEqual([
      {
        key: "drawnMany",
        data: { scene: "Keep", count: "2", names: "Library, Smithy" },
      },
      { key: "skipped", data: { names: "Bedroom" } },
    ]);
  });

  it("names the one room drawn and those left when stopped early", () => {
    // Act
    const words = endWords(markDrawn(drawQueue("Keep", [SMITHY, LIBRARY])));

    // Assert
    expect(words).toEqual([
      { key: "drawnOne", data: { scene: "Keep", names: "Smithy" } },
      { key: "notDrawn", data: { names: "Library" } },
    ]);
  });

  it("says no room was drawn", () => {
    expect(endWords(drawQueue("Keep", []))).toEqual([
      { key: "drawnNone", data: { scene: "Keep" } },
    ]);
  });
});
