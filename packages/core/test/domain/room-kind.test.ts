import { describe, expect, it } from "vitest";
import { roomKind } from "../../src/domain/room-kind.ts";

const room = (subtype: string, identifier?: unknown) => ({
  system: {
    type: { subtype },
    ...(identifier === undefined ? {} : { identifier }),
  },
});

describe("roomKind", () => {
  it("is a DMG room's subtype", () => {
    expect(roomKind(room("smithy", "smithy"))).toBe("smithy");
  });

  it("is a room's identifier when it has no subtype", () => {
    expect(roomKind(room("", "harper-hideout"))).toBe("harper-hideout");
  });

  it("is the identifier of a book room that borrows a DMG room's subtype", () => {
    expect(roomKind(room("menagerie", "emerald-enclave-grove"))).toBe(
      "emerald-enclave-grove",
    );
    expect(roomKind(room("workshop", "artificers-forge"))).toBe(
      "artificers-forge",
    );
    expect(roomKind(room("arcaneStudy", "cult-of-the-dragon-archive"))).toBe(
      "cult-of-the-dragon-archive",
    );
  });

  it("counts a borrowed identifier only on the subtype the book uses", () => {
    // A player's facility relabelled as a book room keeps its own rules
    expect(roomKind(room("barrack", "emerald-enclave-grove"))).toBe("barrack");
    expect(roomKind(room("smithy", "artificers-forge"))).toBe("smithy");
    expect(roomKind(room("", "cult-of-the-dragon-archive"))).toBe("");
  });

  it("keeps the subtype of a renamed DMG room", () => {
    expect(roomKind(room("menagerie", "beast-pens"))).toBe("menagerie");
  });

  it("is empty for a room with neither", () => {
    expect(roomKind(room(""))).toBe("");
    expect(roomKind(room("", 7))).toBe("");
  });
});
