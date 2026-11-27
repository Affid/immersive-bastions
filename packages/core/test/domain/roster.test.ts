import { describe, expect, it } from "vitest";
import {
  freeHirelingSlots,
  moveTargets,
  planMove,
  ROOM_LIMIT,
  unassigned,
  withoutEntry,
  type RoomSlots,
} from "../../src/domain/roster.ts";

const room = (over: Partial<RoomSlots> & { id: string }): RoomSlots => ({
  name: over.id,
  subtype: "smithy",
  hirelings: [],
  hirelingMax: 2,
  defenders: [],
  defenderMax: 0,
  ...over,
});

const smithy = room({ id: "smithy", hirelings: ["a", "b"] });
const garden = room({ id: "garden", subtype: "garden", hirelings: ["c"] });
const library = room({
  id: "library",
  subtype: "library",
  hirelings: ["d"],
  hirelingMax: 1,
});
const warRoom = room({
  id: "war",
  subtype: "warRoom",
  hirelings: ["l1", "l2"],
  hirelingMax: 10,
});
const rooms = [smithy, garden, library, warRoom];

describe("freeHirelingSlots", () => {
  it("counts the slots left, never below zero", () => {
    expect(freeHirelingSlots(garden)).toBe(1);
    expect(freeHirelingSlots(smithy)).toBe(0);
    expect(
      freeHirelingSlots(room({ id: "x", hirelings: ["a", "b", "c"] })),
    ).toBe(0);
  });

  it("gives the War Room none: it grows only by recruiting", () => {
    expect(freeHirelingSlots(warRoom)).toBe(0);
  });
});

describe("moveTargets", () => {
  it("offers rooms with space, then swaps with each hireling of a full room", () => {
    const targets = moveTargets(rooms, {
      roomId: "smithy",
      index: 0,
      uuid: "a",
    });
    expect(targets).toEqual([
      { kind: "move", roomId: "garden" },
      { kind: "swap", roomId: "library", index: 0, uuid: "d" },
    ]);
  });

  it("offers nothing for a lieutenant, or an entry that's gone", () => {
    expect(moveTargets(rooms, { roomId: "war", index: 0, uuid: "l1" })).toEqual(
      [],
    );
    expect(
      moveTargets(rooms, { roomId: "smithy", index: 0, uuid: "zz" }),
    ).toEqual([]);
    expect(
      moveTargets(rooms, { roomId: "nowhere", index: 0, uuid: "a" }),
    ).toEqual([]);
  });

  it("never offers the same room or rooms without hireling slots", () => {
    const basic = room({ id: "basic", subtype: "bedroom", hirelingMax: 0 });
    const targets = moveTargets([garden, basic], {
      roomId: "garden",
      index: 0,
      uuid: "c",
    });
    expect(targets).toEqual([]);
  });
});

describe("planMove", () => {
  it("moves a hireling into a room with space", () => {
    const result = planMove(
      rooms,
      { roomId: "smithy", index: 1, uuid: "b" },
      { kind: "move", roomId: "garden" },
    );
    expect(result).toEqual({
      ok: true,
      changes: [
        { roomId: "smithy", hirelings: ["a"] },
        { roomId: "garden", hirelings: ["c", "b"] },
      ],
    });
  });

  it("swaps two hirelings in place", () => {
    const result = planMove(
      rooms,
      { roomId: "smithy", index: 0, uuid: "a" },
      { kind: "swap", roomId: "library", index: 0, uuid: "d" },
    );
    expect(result).toEqual({
      ok: true,
      changes: [
        { roomId: "smithy", hirelings: ["d", "b"] },
        { roomId: "library", hirelings: ["a"] },
      ],
    });
  });

  it("leaves the inputs untouched", () => {
    planMove(
      rooms,
      { roomId: "smithy", index: 1, uuid: "b" },
      { kind: "move", roomId: "garden" },
    );
    expect(smithy.hirelings).toEqual(["a", "b"]);
    expect(garden.hirelings).toEqual(["c"]);
  });

  it("refuses when the data changed since the window drew", () => {
    const from = { roomId: "smithy", index: 0, uuid: "a" };
    expect(
      planMove(
        rooms,
        { ...from, uuid: "x" },
        { kind: "move", roomId: "garden" },
      ),
    ).toEqual({ ok: false, reason: "gone" });
    expect(planMove(rooms, from, { kind: "move", roomId: "library" })).toEqual({
      ok: false,
      reason: "full",
    });
    expect(
      planMove(rooms, from, {
        kind: "swap",
        roomId: "library",
        index: 0,
        uuid: "q",
      }),
    ).toEqual({
      ok: false,
      reason: "gone",
    });
    expect(planMove(rooms, from, { kind: "move", roomId: "nowhere" })).toEqual({
      ok: false,
      reason: "gone",
    });
  });

  it("refuses moves out of or into the War Room, and into the same room", () => {
    expect(
      planMove(
        rooms,
        { roomId: "war", index: 0, uuid: "l1" },
        { kind: "move", roomId: "garden" },
      ),
    ).toEqual({
      ok: false,
      reason: "fixed",
    });
    expect(
      planMove(
        rooms,
        { roomId: "garden", index: 0, uuid: "c" },
        { kind: "swap", roomId: "war", index: 0, uuid: "l1" },
      ),
    ).toEqual({
      ok: false,
      reason: "fixed",
    });
    expect(
      planMove(
        rooms,
        { roomId: "garden", index: 0, uuid: "c" },
        { kind: "move", roomId: "garden" },
      ),
    ).toEqual({
      ok: false,
      reason: "same",
    });
  });
});

describe("rooms with far more entries than any room has slots", () => {
  it("take no part in moves, so nothing is written back from them", () => {
    const flooded = room({
      id: "flood",
      hirelings: Array.from(
        { length: ROOM_LIMIT + 1 },
        (_v, i) => `x${String(i)}`,
      ),
      hirelingMax: 200,
    });
    const targets = moveTargets([smithy, garden, flooded], {
      roomId: "garden",
      index: 0,
      uuid: "c",
    });

    expect(targets.some((t) => t.roomId === "flood")).toBe(false);
    expect(
      moveTargets([flooded, garden], { roomId: "flood", index: 0, uuid: "x0" }),
    ).toEqual([]);
  });
});

describe("withoutEntry", () => {
  it("removes exactly the entry at its index", () => {
    expect(withoutEntry(["d", "d", "e"], 1, "d")).toEqual(["d", "e"]);
  });

  it("refuses when the entry at that index isn't the one meant", () => {
    expect(withoutEntry(["d", "e"], 1, "d")).toBeUndefined();
    expect(withoutEntry(["d"], 4, "d")).toBeUndefined();
  });
});

describe("unassigned", () => {
  it("lists staff found in no room's hirelings or defenders", () => {
    const menagerie = room({
      id: "m",
      subtype: "menagerie",
      defenders: ["bear"],
      defenderMax: 16,
    });
    expect(
      unassigned(["a", "bear", "lost", "c"], [smithy, garden, menagerie]),
    ).toEqual(["lost"]);
  });
});
