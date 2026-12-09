import { describe, expect, it } from "vitest";
import { bookOf } from "../../src/domain/book-rooms.ts";
import {
  ARTIFICERS_FORGE,
  CONSTRUCT_FORGE,
  DRAGONMARK_OUTPOST,
  INQUISITIVE_AGENCY,
  KUNDARAK_VAULT,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
  MUSEUM,
  NAVIGATORS_HELM,
  ORIEN_HELM,
} from "../../src/domain/khorvaire-rooms.ts";
import { roomKind } from "../../src/domain/room-kind.ts";

const KINDS = [
  ARTIFICERS_FORGE,
  CONSTRUCT_FORGE,
  DRAGONMARK_OUTPOST,
  INQUISITIVE_AGENCY,
  KUNDARAK_VAULT,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
  MUSEUM,
  NAVIGATORS_HELM,
  ORIEN_HELM,
];

describe("the Forge of the Artificer rooms part 3 gives results", () => {
  it("are ten different kinds, each a Forge of the Artificer room", () => {
    // Act
    const books = KINDS.map((kind) => bookOf(kind));

    // Assert
    expect(new Set(KINDS).size).toBe(10);
    expect(books).toEqual(Array.from({ length: 10 }, () => "efa"));
  });

  it("are dnd5e's identifiers for the book's rooms, which have no subtype", () => {
    // Arrange
    const museum = { system: { type: { subtype: "" }, identifier: "museum" } };
    const agency = {
      system: { type: { subtype: "" }, identifier: "inquisitive-agency" },
    };

    // Act and assert
    expect(roomKind(museum)).toBe(MUSEUM);
    expect(roomKind(agency)).toBe(INQUISITIVE_AGENCY);
    expect(ORIEN_HELM).toBe("orien-helm");
  });
});
