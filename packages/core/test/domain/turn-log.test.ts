import { describe, expect, it } from "vitest";
import {
  MAX_ENTRIES,
  MAX_LINES,
  addEntry,
  newestEntry,
  readTurnLog,
  type TurnLogEntry,
} from "../../src/domain/turn-log.ts";
import type { UndoRecord } from "../../src/domain/turn-undo.ts";

const undo = (turn: number): UndoRecord => ({
  turn,
  fields: [{ doc: "gm", path: "turn", before: turn - 1, after: turn }],
  coins: [],
  made: [],
  deleted: [],
  cards: [],
});

const entry = (
  turn: number,
  extra: Partial<TurnLogEntry> = {},
): TurnLogEntry => ({
  turn,
  at: turn * 604_800,
  days: 7,
  mode: "orders",
  completed: [
    { facilityId: "abcdefghijklmnop", name: "Smithy", order: "craft" },
  ],
  delivered: [{ name: "Longsword", quantity: 2 }],
  gold: { in: 120, out: 140 },
  ...extra,
});

describe("readTurnLog", () => {
  it("reads entries keyed by their turn", () => {
    // Arrange
    const raw = {
      "3": entry(3),
      "4": entry(4, { event: "attack", held: true, undo: undo(4) }),
    };

    // Act
    const log = readTurnLog(raw);

    // Assert
    expect(Object.keys(log)).toEqual(["3", "4"]);
    expect(log["4"]?.event).toBe("attack");
    expect(log["4"]?.undo?.turn).toBe(4);
  });

  it("drops malformed entries and keys that don't match", () => {
    // Arrange
    const raw = {
      "2": entry(3),
      "5": { ...entry(5), mode: "sleep" },
      "6": { ...entry(6), gold: { in: -1, out: 0 } },
      "7": { ...entry(7), event: "<b>" },
      "8": entry(8),
    };

    // Act
    const log = readTurnLog(raw);

    // Assert
    expect(Object.keys(log)).toEqual(["8"]);
  });

  it("keeps an entry whose undo record is unreadable, without it", () => {
    // Arrange
    const raw = { "4": { ...entry(4), undo: { turn: 4, fields: "x" } } };

    // Act
    const log = readTurnLog(raw);

    // Assert
    expect(log["4"]).toBeDefined();
    expect(log["4"]?.undo).toBeUndefined();
  });

  it("keeps the newest entries only, and caps lists and names", () => {
    // Arrange
    const lines = Array.from({ length: MAX_LINES + 5 }, (_, i) => ({
      name: `Item ${String(i)}`,
      quantity: 1,
    }));
    const raw = Object.fromEntries(
      Array.from({ length: MAX_ENTRIES + 3 }, (_, i) => [
        String(i + 1),
        entry(i + 1, {
          delivered: lines,
          completed: [
            {
              facilityId: "abcdefghijklmnop",
              name: "x".repeat(300),
              order: "craft",
            },
          ],
        }),
      ]),
    );

    // Act
    const log = readTurnLog(raw);

    // Assert
    expect(Object.keys(log)).toHaveLength(MAX_ENTRIES);
    expect(log["1"]).toBeUndefined();
    expect(log[String(MAX_ENTRIES + 3)]?.delivered).toHaveLength(MAX_LINES);
    expect(log["4"]?.completed[0]?.name).toHaveLength(100);
  });

  it("keeps why a turn has no undo record, and no other reason", () => {
    // Arrange
    const raw = {
      "4": { ...entry(4), noUndo: "mixed" },
      "5": { ...entry(5), noUndo: "odd" },
    };

    // Act
    const log = readTurnLog(raw);

    // Assert
    expect(log["4"]?.noUndo).toBe("mixed");
    expect(log["5"]?.noUndo).toBeUndefined();
  });

  it("reads nothing from a value that isn't an object", () => {
    expect(readTurnLog(null)).toEqual({});
    expect(readTurnLog([entry(1)])).toEqual({});
  });
});

describe("newestEntry", () => {
  it("finds the highest turn", () => {
    // Arrange
    const log = readTurnLog({ "9": entry(9), "10": entry(10), "2": entry(2) });

    // Act / Assert
    expect(newestEntry(log)?.turn).toBe(10);
    expect(newestEntry({})).toBeUndefined();
  });
});

describe("addEntry", () => {
  it("adds the turn, takes the undo record off the one before", () => {
    // Arrange
    const log = readTurnLog({ "3": entry(3, { undo: undo(3) }) });

    // Act
    const change = addEntry(log, entry(4, { undo: undo(4) }));

    // Assert
    expect(change.put.turn).toBe(4);
    expect(change.stripUndo).toEqual(["3"]);
    expect(change.drop).toEqual([]);
  });

  it("drops the oldest past the limit and a same-turn entry is replaced", () => {
    // Arrange
    const log = readTurnLog(
      Object.fromEntries(
        Array.from({ length: MAX_ENTRIES }, (_, i) => [
          String(i + 1),
          entry(i + 1),
        ]),
      ),
    );

    // Act
    const change = addEntry(log, entry(MAX_ENTRIES + 1));
    const again = addEntry(log, entry(MAX_ENTRIES));

    // Assert
    expect(change.drop).toEqual(["1"]);
    expect(again.drop).toEqual([]);
    expect(again.stripUndo).toEqual([]);
  });
});
