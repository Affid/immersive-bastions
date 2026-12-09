import { describe, expect, it } from "vitest";
import { diffSnapshots, type Snapshot } from "../../src/domain/turn-diff.ts";
import {
  blockerLines,
  ownersLines,
  undoLines,
  type LineNames,
} from "../../src/domain/turn-lines.ts";
import type { TurnLogEntry } from "../../src/domain/turn-log.ts";
import type { Json, UndoRecord } from "../../src/domain/turn-undo.ts";
import { FAC, after, before } from "./turn-fixtures.ts";

const names: LineNames = {
  character: "Kira",
  facility: (id) => (id === FAC ? "Smithy" : "?"),
  item: () => "Rope",
  staff: () => "Ann",
};

function recordOf(): UndoRecord {
  const diff = diffSnapshots(before(), after(), 4);
  if (!("record" in diff)) throw new Error("no record");
  return diff.record;
}

const quiet: TurnLogEntry = {
  turn: 4,
  at: 1,
  days: 7,
  mode: "orders",
  completed: [],
  delivered: [],
  gold: { in: 0, out: 0 },
};

const entry: TurnLogEntry = { ...quiet, event: "attack" };

const keys = (lines: readonly { key: string }[]) => lines.map((l) => l.key);

describe("undoLines", () => {
  it("says what the undo puts back", () => {
    // Act
    const lines = undoLines(entry, recordOf(), names);

    // Assert
    expect(lines).toContainEqual({
      icon: "facility",
      key: "order",
      data: { facility: "Smithy", order: "craft", days: "6", max: "7" },
    });
    expect(lines).toContainEqual({
      icon: "storage",
      key: "stored",
      data: { name: "Longsword", count: "2" },
    });
    expect(lines).toContainEqual({
      icon: "storage",
      key: "quantity",
      data: { name: "Rope", count: "1" },
    });
    expect(lines).toContainEqual({
      icon: "coins",
      key: "purseOut",
      data: { gold: "30" },
    });
    expect(keys(lines)).toEqual(
      expect.arrayContaining([
        "staffOut",
        "effectOut",
        "pageOut",
        "ledgerOut",
        "event",
        "card",
        "turn",
      ]),
    );
  });

  it("names a shut room, staff counts and a dead creature", () => {
    // Arrange
    const record: UndoRecord = {
      turn: 2,
      fields: [
        {
          doc: `facility:${FAC}`,
          path: "system.disabled",
          before: false,
          after: true,
        },
        {
          doc: `facility:${FAC}`,
          path: "system.defenders.value",
          before: ["a", "b"],
          after: ["a"],
        },
        {
          doc: "staff:s1",
          path: "flags.immersive-bastions.status",
          after: "dead",
        },
        { doc: "gm", path: "idleTurns", before: 1, after: 2 },
      ],
      coins: [
        {
          doc: "character",
          before: { pp: 0, gp: 50, ep: 0, sp: 0, cp: 0 },
          after: { pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 },
        },
      ],
      made: [],
      deleted: [],
      cards: [],
    };

    // Act
    const lines = undoLines(quiet, record, names);

    // Assert
    expect(keys(lines)).toEqual([
      "open",
      "defendersBack",
      "staffBack",
      "coinsIn",
      "neglect",
    ]);
    expect(lines[1]?.data).toEqual({ facility: "Smithy", count: "1" });
    expect(lines[3]?.data).toEqual({ gold: "40", character: "Kira" });
  });

  it("names the marks of visitors an attack sent away", () => {
    // Arrange: the turn's end used up a Harper Hideout's mark
    const record: UndoRecord = {
      turn: 2,
      fields: [
        {
          doc: "bastion",
          path: "flags.immersive-bastions.departed.room1",
          before: 5,
        },
      ],
      coins: [],
      made: [],
      deleted: [],
      cards: [],
    };

    // Act / Assert
    expect(undoLines(quiet, record, names)).toEqual([
      { icon: "record", key: "departed", data: { count: "1" } },
    ]);
  });

  it("names the Museum's study, whose days the undo puts back", () => {
    // Arrange: an advance counted two days of study
    const study = { facilityId: FAC, origin: "khyber", startedAt: 1 };
    const withStudy = (snap: Snapshot, days: number): Snapshot => ({
      ...snap,
      flags: {
        ...(snap.flags as Readonly<Record<string, Json>>),
        study: { ...study, days },
      },
    });
    const diff = diffSnapshots(
      withStudy(before(), 3),
      withStudy(after(), 5),
      4,
    );
    if (!("record" in diff)) throw new Error("no record");

    // Act
    const lines = undoLines(quiet, diff.record, names);

    // Assert
    expect(diff.record.fields).toContainEqual({
      doc: "bastion",
      path: "flags.immersive-bastions.study.days",
      before: 3,
      after: 5,
    });
    expect(lines).toContainEqual({
      icon: "record",
      key: "study",
      data: { count: "1" },
    });
  });

  it("falls back to a plain line for other facility changes", () => {
    // Arrange
    const record: UndoRecord = {
      turn: 2,
      fields: [
        {
          doc: `facility:${FAC}`,
          path: "system.trade.stock.stocked",
          before: true,
          after: false,
        },
      ],
      coins: [],
      made: [],
      deleted: [],
      cards: [],
    };

    // Act / Assert
    expect(keys(undoLines(entry, record, names))).toEqual(["changed", "event"]);
  });
});

describe("blockerLines", () => {
  it("says what keeps the undo from running", () => {
    // Act
    const lines = blockerLines(
      [
        {
          kind: "changed",
          doc: `facility:${FAC}`,
          path: "system.progress.order",
        },
        { kind: "gone", doc: `facility:other` },
        { kind: "gone", doc: "item:bastion:item000000000002" },
        {
          kind: "changed",
          doc: "bastion",
          path: "flags.immersive-bastions.ledger.e2",
        },
        {
          kind: "changed",
          doc: "bastion",
          path: "flags.immersive-bastions.eventChoices.c",
        },
        {
          kind: "changed",
          doc: "bastion",
          path: "flags.immersive-bastions.visits",
        },
        { kind: "changed", doc: "gm", path: "turn" },
        { kind: "coins", doc: "bastion" },
        { kind: "coins", doc: "character" },
        { kind: "claimed", doc: "card:x" },
        { kind: "changed", doc: "staff:staff00000000002" },
        { kind: "gone", doc: "effect:effect0000000002" },
        { kind: "gone", doc: "page:a.b" },
        { kind: "changed", doc: "item:character:x", path: "system.quantity" },
      ],
      recordOf(),
      names,
    );

    // Assert
    expect(keys(lines)).toEqual([
      "facilityOrder",
      "facilityGone",
      "itemGone",
      "ledgerChanged",
      "choiceAnswered",
      "recordsChanged",
      "turnChanged",
      "purseSpent",
      "coinsSpent",
      "claimed",
      "staffChanged",
      "effectChanged",
      "pageChanged",
      "itemChanged",
    ]);
    expect(lines[2]?.data).toEqual({ name: "Longsword" });
  });
});

describe("ownersLines", () => {
  it("leaves out a held event and its choice, and keeps the rest", () => {
    // Arrange
    const lines = [
      { icon: "event" as const, key: "event", data: { event: "attack" } },
      { icon: "record" as const, key: "choicesOut", data: { count: "1" } },
      { icon: "turn" as const, key: "turn", data: { turn: "3" } },
    ];

    // Act / Assert
    expect(
      ownersLines(lines, { ...entry, held: true }).map((l) => l.key),
    ).toEqual(["turn"]);
    expect(ownersLines(lines, entry)).toHaveLength(3);
  });
});
