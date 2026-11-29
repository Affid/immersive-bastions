import { describe, expect, it } from "vitest";
import {
  choiceOf,
  dueChoices,
  readRoomChoices,
  type RoomChoice,
} from "../../src/domain/room-choices.ts";

const choice = (overrides: Partial<RoomChoice> = {}): RoomChoice => ({
  id: "c1",
  facilityId: "f1",
  room: "Theater",
  turn: 3,
  ...overrides,
});

describe("readRoomChoices", () => {
  it("keeps well-formed choices keyed by their own id, cleaned", () => {
    // Arrange
    const raw = {
      c1: choice(),
      c2: choice({ id: "c2", room: "Stage {x} @y" }),
      c3: choice({ id: "nope" }),
      c4: choice({ id: "c4", turn: -1 }),
      c5: choice({ id: "c5", facilityId: "bad id" }),
      c6: { ...choice({ id: "c6" }), room: 5 },
      c7: choice({ id: "c7", turn: 2_000_000 }),
    };

    // Act
    const read = readRoomChoices(raw, 20);

    // Assert
    expect(Object.keys(read)).toEqual(["c1", "c2"]);
    expect(read.c2?.room).toBe("Stage x y");
  });

  it("reads at most the cap, and nothing from a non-object", () => {
    const many = Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [
        `c${String(i)}`,
        choice({ id: `c${String(i)}` }),
      ]),
    );
    expect(Object.keys(readRoomChoices(many, 5))).toHaveLength(5);
    expect(readRoomChoices(null, 5)).toEqual({});
    expect(readRoomChoices([choice()], 5)).toEqual({});
  });
});

describe("choiceOf and dueChoices", () => {
  it("finds own keys only, and the choices of an earlier turn", () => {
    const read = readRoomChoices(
      { c1: choice({ turn: 2 }), c2: choice({ id: "c2", turn: 3 }) },
      20,
    );
    expect(choiceOf(read, "c1")?.id).toBe("c1");
    expect(choiceOf(read, "constructor")).toBeUndefined();
    expect(dueChoices(read, 3).map((c) => c.id)).toEqual(["c1"]);
  });
});
