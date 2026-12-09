import { describe, expect, it } from "vitest";
import { undoLines } from "../../src/domain/turn-lines.ts";
import type { UndoRecord } from "../../src/domain/turn-undo.ts";
import {
  addReturns,
  MAX_RETURNS,
  passReturnDays,
  readReturns,
  rejoining,
  RETURN_DAYS,
} from "../../src/domain/undead-returns.ts";

const ROOM = "necropolis000001";
const OTHER = "necropolis000002";

describe("readReturns", () => {
  it("keeps each room's days left, checked", () => {
    // Arrange
    const raw = {
      [ROOM]: [14, 7, 0, 15, 2.5, "3", 1],
      [OTHER]: [3],
      short: [5],
      ["x".repeat(16)]: "not a list",
      ["y".repeat(16)]: [],
    };

    // Act
    const returns = readReturns(raw);

    // Assert
    expect(returns).toEqual({ [ROOM]: [14, 7, 1], [OTHER]: [3] });
  });

  it("reads at most eight per room, and nothing from a non-record", () => {
    expect(readReturns({ [ROOM]: Array(12).fill(5) })[ROOM]).toHaveLength(
      MAX_RETURNS,
    );
    expect(readReturns(null)).toEqual({});
    expect(readReturns([[5]])).toEqual({});
    expect(readReturns("abc")).toEqual({});
  });
});

describe("addReturns", () => {
  it("adds 14 days for each undead defender lost, eight at most", () => {
    // Arrange
    const returns = { [ROOM]: [3, 5] };

    // Act and assert
    expect(addReturns(returns, ROOM, 2)).toEqual([3, 5, 14, 14]);
    expect(addReturns(returns, OTHER, 1)).toEqual([RETURN_DAYS]);
    expect(addReturns(returns, ROOM, 9)).toHaveLength(MAX_RETURNS);
  });

  it("adds them at the days given, for those to try again", () => {
    // Arrange
    const returns = { [ROOM]: [7] };

    // Act and assert
    expect(addReturns(returns, ROOM, 2, 1)).toEqual([7, 1, 1]);
  });
});

describe("passReturnDays", () => {
  it("takes the days off and counts those due back, by room", () => {
    // Arrange
    const returns = { [ROOM]: [14, 7, 3], [OTHER]: [5] };

    // Act
    const passed = passReturnDays(returns, 7);

    // Assert
    expect(passed.kept).toEqual({ [ROOM]: [7] });
    expect(passed.due).toEqual({ [ROOM]: 2, [OTHER]: 1 });
  });

  it("changes nothing for no whole day", () => {
    const returns = { [ROOM]: [14] };

    expect(passReturnDays(returns, 0)).toEqual({ kept: returns, due: {} });
    expect(passReturnDays(returns, Number.NaN)).toEqual({
      kept: returns,
      due: {},
    });
    expect(passReturnDays(returns, 1.5).kept).toEqual({ [ROOM]: [13] });
  });
});

describe("rejoining", () => {
  it("takes the room's free places, none while it is shut", () => {
    expect(rejoining(3, { open: true, free: 5 })).toBe(3);
    expect(rejoining(3, { open: true, free: 2 })).toBe(2);
    expect(rejoining(3, { open: true, free: -1 })).toBe(0);
    expect(rejoining(3, { open: false, free: 5 })).toBe(0);
  });
});

describe("undoLines and the undead coming back", () => {
  it("names the returns the undo puts back", () => {
    // Arrange
    const record: UndoRecord = {
      turn: 3,
      fields: [
        {
          doc: "bastion",
          path: `flags.immersive-bastions.undeadReturns.${ROOM}`,
          before: [14],
          after: [7],
        },
      ],
      coins: [],
      made: [],
      deleted: [],
      cards: [],
    };
    const entry = {
      turn: 3,
      at: 1,
      days: 7,
      mode: "orders" as const,
      completed: [],
      delivered: [],
      gold: { in: 0, out: 0 },
    };
    const names = {
      character: "Kira",
      facility: () => "?",
      item: () => "?",
      staff: () => "?",
    };

    // Act
    const lines = undoLines(entry, record, names);

    // Assert
    expect(lines).toContainEqual({
      icon: "record",
      key: "returns",
      data: { count: "1" },
    });
  });
});
