import { describe, expect, it } from "vitest";
import {
  MAX_ENTRIES,
  readLogEntries,
  readTurnDays,
  readTurnFacts,
} from "../../src/domain/turn-log-read.ts";

const raw = (turn: number, extra: Record<string, unknown> = {}) => ({
  turn,
  at: turn * 604_800,
  days: 7,
  mode: "maintain",
  completed: [],
  delivered: [{ name: "Rations", quantity: 100 }],
  gold: { in: 0, out: 25 },
  ...extra,
});

describe("readTurnFacts", () => {
  it("reads what a turn did, without its undo record", () => {
    // Arrange
    const value = raw(4, {
      event: "all-is-well",
      undo: { turn: 4 },
      noUndo: "late",
    });

    // Act
    const facts = readTurnFacts("4", value);

    // Assert
    expect(facts).toEqual({
      turn: 4,
      at: 4 * 604_800,
      days: 7,
      mode: "maintain",
      event: "all-is-well",
      completed: [],
      delivered: [{ name: "Rations", quantity: 100 }],
      gold: { in: 0, out: 25 },
      noUndo: "late",
    });
    expect(facts && "undo" in facts).toBe(false);
  });

  it("refuses an entry under another turn's key or with a bad field", () => {
    expect(readTurnFacts("5", raw(4))).toBeUndefined();
    expect(readTurnFacts("4", raw(4, { days: -1 }))).toBeUndefined();
    expect(readTurnFacts("4", raw(4, { at: Infinity }))).toBeUndefined();
    expect(readTurnFacts("4", raw(4, { held: "yes" }))?.held).toBeUndefined();
    expect(
      readTurnFacts("4", raw(4, { withDays: "yes" }))?.withDays,
    ).toBeUndefined();
    expect(readTurnFacts("4", "entry")).toBeUndefined();
  });

  it("leaves out lines it can't read", () => {
    // Arrange
    const value = raw(4, {
      completed: [
        { facilityId: "abc", name: "Smithy", order: "craft" },
        { facilityId: "a b", name: "Smithy", order: "craft" },
        { facilityId: "abc", name: "", order: "craft" },
        { facilityId: "abc", name: "Smithy", order: "<b>" },
      ],
      delivered: [{ name: "Rope", quantity: 1.5 }, "Rope"],
    });

    // Act
    const facts = readTurnFacts("4", value);

    // Assert
    expect(facts?.completed).toEqual([
      { facilityId: "abc", name: "Smithy", order: "craft" },
    ]);
    expect(facts?.delivered).toEqual([]);
  });
});

describe("readTurnFacts and the days' marker", () => {
  it("reads that an entry holds its days' lines", () => {
    // Act
    const facts = readTurnFacts("4", raw(4, { days: 0, withDays: true }));

    // Assert
    expect(facts?.withDays).toBe(true);
  });
});

describe("readTurnDays", () => {
  it("reads what the days of a bastion turn did, with the log's limits", () => {
    // Arrange
    const value = {
      completed: [
        { facilityId: "abc", name: "Smithy", order: "craft" },
        { facilityId: "a b", name: "Smithy", order: "craft" },
      ],
      delivered: [
        { name: "Longsword", quantity: 1 },
        { name: "Rope", quantity: -1 },
      ],
      gold: { in: 10, out: 0 },
      extra: "ignored",
    };

    // Act
    const days = readTurnDays(value);

    // Assert
    expect(days).toEqual({
      completed: [{ facilityId: "abc", name: "Smithy", order: "craft" }],
      delivered: [{ name: "Longsword", quantity: 1 }],
      gold: { in: 10, out: 0 },
    });
  });

  it("reads bad gold as none, and a record that holds nothing as none", () => {
    // Act / Assert
    expect(
      readTurnDays({
        completed: [{ facilityId: "abc", name: "Smithy", order: "craft" }],
        gold: { in: -5, out: 0 },
      })?.gold,
    ).toEqual({ in: 0, out: 0 });
    expect(readTurnDays({ completed: [], delivered: [] })).toBeUndefined();
    expect(readTurnDays({ gold: { in: 0, out: 0 } })).toBeUndefined();
    expect(readTurnDays({ gold: { in: 3, out: 0 } })?.gold.in).toBe(3);
    expect(readTurnDays("days")).toBeUndefined();
    expect(readTurnDays(undefined)).toBeUndefined();
  });
});

describe("readLogEntries", () => {
  it("reads the newest entries, oldest first, with the reader given", () => {
    // Arrange
    const log = Object.fromEntries(
      Array.from({ length: MAX_ENTRIES + 2 }, (_, i) => [
        String(i + 1),
        raw(i + 1),
      ]),
    );

    // Act
    const entries = readLogEntries(log, readTurnFacts);

    // Assert
    expect(entries).toHaveLength(MAX_ENTRIES);
    expect(entries[0]?.turn).toBe(3);
    expect(entries.at(-1)?.turn).toBe(MAX_ENTRIES + 2);
  });

  it("skips keys too long to be a turn, and values that aren't a log", () => {
    // Arrange
    const log = { ["9".repeat(65)]: raw(1), "2": raw(2) };

    // Act / Assert
    expect(readLogEntries(log, readTurnFacts).map((e) => e.turn)).toEqual([2]);
    expect(readLogEntries(null, readTurnFacts)).toEqual([]);
    expect(readLogEntries([raw(1)], readTurnFacts)).toEqual([]);
  });
});
