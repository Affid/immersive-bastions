import { describe, expect, it } from "vitest";
import {
  placeWords,
  undrawn,
  undrawnWords,
} from "../../src/domain/draw-place.ts";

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
