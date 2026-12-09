import { describe, expect, it } from "vitest";
import {
  bannerWords,
  current,
  drawQueue,
  endWords,
  markDrawn,
  markSkipped,
} from "../../src/domain/draw-rooms.ts";

const SMITHY = { uuid: "Actor.a.Item.s", name: "Smithy" };
const LIBRARY = { uuid: "Actor.a.Item.l", name: "Library" };
const BEDROOM = { uuid: "Actor.a.Item.b", name: "Bedroom" };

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
