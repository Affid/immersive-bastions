import { describe, expect, it } from "vitest";
import { bookOf } from "../../src/domain/book-rooms.ts";
import {
  AMETHYST_DEN,
  HARPER_HIDEOUT,
  NECROPOLIS,
  NOBLE_RESIDENCE,
  TOURNAMENT_FIELD,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";

describe("the Heroes of Faerûn rooms part 2 gives results", () => {
  it("are six different kinds, each a Heroes of Faerûn room", () => {
    // Arrange
    const kinds = [
      AMETHYST_DEN,
      HARPER_HIDEOUT,
      NOBLE_RESIDENCE,
      TOURNAMENT_FIELD,
      NECROPOLIS,
      ZHENTARIM_STATION,
    ];

    // Act
    const books = kinds.map((kind) => bookOf(kind));

    // Assert
    expect(new Set(kinds).size).toBe(6);
    expect(books).toEqual(Array.from({ length: 6 }, () => "hof"));
  });

  it("are dnd5e's identifiers for the book's rooms", () => {
    expect(AMETHYST_DEN).toBe("amethyst-dragon-den");
    expect(ZHENTARIM_STATION).toBe("zhentarim-travel-station");
  });
});
