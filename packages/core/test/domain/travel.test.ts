import { describe, expect, it } from "vitest";
import {
  canPickPlane,
  type ManifestPlane,
} from "../../src/domain/khorvaire-charms.ts";
import {
  INQUISITIVE_AGENCY,
  isHelm,
  isTravel,
  LYRANDAR_HELM,
  MANIFEST_ZONE,
  MUSEUM,
  NAVIGATORS_HELM,
  ORIEN_HELM,
  settlingOrder,
} from "../../src/domain/khorvaire-rooms.ts";
import { lockMaintain, lockTravel } from "../../src/domain/order-lock.ts";
import {
  asksQuestion,
  questionFits,
  questionKinds,
} from "../../src/domain/order-questions.ts";
import { outcomeOf } from "../../src/domain/outcomes.ts";
import { noteFromForm, readNote } from "../../src/domain/research.ts";
import { undoLines, type LineNames } from "../../src/domain/turn-lines.ts";
import type { TurnLogEntry } from "../../src/domain/turn-log.ts";
import {
  afterOrder,
  closeTurn,
  NEW_TURN,
  PRESENT,
  type CloseOptions,
} from "../../src/domain/turn-mode.ts";
import { diffSnapshots, type Snapshot } from "../../src/domain/turn-diff.ts";
import {
  pathAllowed,
  type Json,
  type UndoRecord,
} from "../../src/domain/turn-undo.ts";
import { FAC, after, before } from "./turn-fixtures.ts";

const HELMS = [LYRANDAR_HELM, NAVIGATORS_HELM, ORIEN_HELM];

const BY_THE_BOOK: CloseOptions = {
  autoMaintain: false,
  rollOnAutoMaintain: false,
  neglect: false,
  ownerLevel: 9,
};

describe("the rooms of a bastion that travels", () => {
  it("knows the three helms, and a helm's Empower as Travel", () => {
    // Act
    const helms = HELMS.map(isHelm);
    const travels = HELMS.map((kind) => isTravel(kind, "empower"));

    // Assert
    expect(helms).toEqual([true, true, true]);
    expect(travels).toEqual([true, true, true]);
    expect(isHelm(MANIFEST_ZONE)).toBe(false);
    expect(isTravel(LYRANDAR_HELM, "maintain")).toBe(false);
    expect(isTravel(MANIFEST_ZONE, "empower")).toBe(false);
  });

  it("names the order a move stops and settles: the Agency's and the Zone's", () => {
    expect(settlingOrder(INQUISITIVE_AGENCY)).toBe("research");
    expect(settlingOrder(MANIFEST_ZONE)).toBe("empower");
    expect(settlingOrder(MUSEUM)).toBeUndefined();
    expect(settlingOrder("toString")).toBeUndefined();
  });
});

describe("the travel mark in the turn record", () => {
  it("is set by a recorded Travel, which makes the turn an Orders turn", () => {
    // Act
    const record = afterOrder(NEW_TURN, true);

    // Assert
    expect(record).toMatchObject({ mode: "orders", travel: true });
    expect(NEW_TURN.travel).toBe(false);
  });

  it("stays once set, and other orders leave it alone", () => {
    const marked = afterOrder(NEW_TURN, true);

    expect(afterOrder(marked).travel).toBe(true);
    expect(afterOrder(NEW_TURN).travel).toBe(false);
  });

  it("keeps a Maintain turn as it is", () => {
    const maintain = { ...NEW_TURN, mode: "maintain" as const };

    expect(afterOrder(maintain, true)).toMatchObject({
      mode: "maintain",
      travel: true,
    });
  });

  it("rolls the Bastion Event at the turn's end, once, and clears", () => {
    // Arrange
    const travel = afterOrder(NEW_TURN, true);

    // Act
    const open = closeTurn(travel, PRESENT, BY_THE_BOOK);
    const rolled = closeTurn(
      { ...travel, eventRolled: true },
      PRESENT,
      BY_THE_BOOK,
    );

    // Assert
    expect(open.rollEvent).toBe(true);
    expect(open.maintained).toBe(false);
    expect(open.next.travel).toBe(false);
    expect(rolled.rollEvent).toBe(false);
  });

  it("is locked at the GM's lock, its event to be rolled", () => {
    // Arrange
    const travel = afterOrder(NEW_TURN, true);

    // Act
    const locked = lockTravel(travel);

    // Assert
    expect(locked).toMatchObject({ eventRolled: true, travel: true });
    expect(lockTravel(NEW_TURN)).toBeUndefined();
    expect(lockTravel({ ...travel, eventRolled: true })).toBeUndefined();
    expect(lockMaintain(travel)).toBeUndefined();
  });
});

describe("the destination, asked when Travel is issued", () => {
  it("is asked by a helm's Empower only", () => {
    // Act
    const kinds = HELMS.map((kind) => questionKinds(kind, "empower"));

    // Assert
    expect(kinds).toEqual([["travel"], ["travel"], ["travel"]]);
    expect(asksQuestion(LYRANDAR_HELM, "maintain")).toBe(false);
    expect(asksQuestion(MANIFEST_ZONE, "empower")).toBe(false);
  });

  it("is a note of kind travel, cleaned and checked like the others", () => {
    // Act
    const note = readNote({ kind: "travel", destination: " Port {x} Town " });

    // Assert
    expect(note).toEqual({ kind: "travel", destination: "Port x Town" });
    expect(readNote({ kind: "travel", destination: "" })).toBeUndefined();
    expect(readNote({ kind: "travel" })).toBeUndefined();
    expect(
      readNote({ kind: "travel", destination: "x".repeat(900) }),
    ).toBeUndefined();
  });

  it("comes from the dialog's field, and fits only a helm's Empower", () => {
    // Act
    const note = noteFromForm({ destination: "The coast" }, ["travel"]);

    // Assert
    expect(note).toEqual({ kind: "travel", destination: "The coast" });
    expect(noteFromForm({ destination: "The coast" }, ["watch"])).toBe(
      undefined,
    );
    expect(
      questionFits(ORIEN_HELM, "empower", note ?? { kind: "trinket" }),
    ).toBe(true);
    expect(
      questionFits(INQUISITIVE_AGENCY, "research", note ?? { kind: "trinket" }),
    ).toBe(false);
  });
});

describe("the end of a Travel", () => {
  it("is an outcome of its own for each helm", () => {
    expect(HELMS.map((kind) => outcomeOf(kind, "empower"))).toEqual([
      "travel",
      "travel",
      "travel",
    ]);
    expect(outcomeOf(LYRANDAR_HELM, "maintain")).toBeUndefined();
  });
});

describe("the Manifest Zone's plane after a move", () => {
  it("is open to its owner again while the Zone relinks", () => {
    const stored: ManifestPlane = "fernia";

    expect(canPickPlane(stored, false)).toBe(false);
    expect(canPickPlane(stored, false, true)).toBe(true);
    expect(canPickPlane(stored, true)).toBe(true);
  });
});

describe("the turn log's undo of travel and settling", () => {
  const names: LineNames = {
    character: "Kira",
    facility: (id) => (id === "agency1" ? "Inquisitive Agency" : "?"),
    item: () => "",
    staff: () => "",
  };
  const quiet: TurnLogEntry = {
    turn: 4,
    at: 1,
    days: 7,
    mode: "orders",
    completed: [],
    delivered: [],
    gold: { in: 0, out: 0 },
  };
  const record = (fields: UndoRecord["fields"]): UndoRecord => ({
    turn: 4,
    fields,
    coins: [],
    made: [],
    deleted: [],
    cards: [],
  });
  const UNSETTLED = "flags.immersive-bastions.unsettled";

  it("captures the mark and a room's settling, and may write them back", () => {
    // Arrange: a Travel turn whose end unsettled the room
    const travelled = (
      snap: Snapshot,
      travel: boolean,
      flags: Readonly<Record<string, Json>>,
    ): Snapshot => ({
      ...snap,
      flags: {
        ...(snap.flags as Readonly<Record<string, Json>>),
        turnRecord: { mode: "orders", eventRolled: false, travel },
      },
      facilities: {
        [FAC]: {
          name: "Inquisitive Agency",
          data: { system: {}, flags: { "immersive-bastions": flags } },
        },
      },
    });
    const diff = diffSnapshots(
      travelled(before(), true, {}),
      travelled(after(), false, { unsettled: true }),
      4,
    );
    if (!("record" in diff)) throw new Error("no record");

    // Act
    const fields = diff.record.fields.filter(
      (f) => f.path.endsWith("travel") || f.path.endsWith("unsettled"),
    );

    // Assert
    expect(fields).toEqual([
      {
        doc: "bastion",
        path: "flags.immersive-bastions.turnRecord.travel",
        before: true,
        after: false,
      },
      { doc: `facility:${FAC}`, path: UNSETTLED, after: true },
    ]);
    expect(
      fields.every((f) =>
        pathAllowed(f.doc === "bastion" ? "bastion" : "facility", f.path),
      ),
    ).toBe(true);
  });

  it("names the travel mark the undo puts back", () => {
    // Arrange: the turn's end cleared the mark
    const fields = [
      {
        doc: "bastion",
        path: "flags.immersive-bastions.turnRecord.travel",
        before: true,
        after: false,
      },
    ];

    // Act
    const lines = undoLines(quiet, record(fields), names);

    // Assert
    expect(lines).toEqual([{ icon: "turn", key: "travel", data: {} }]);
  });

  it("names a room a Travel unsettled, and one that settled", () => {
    // Arrange
    const unsettled = [
      { doc: "facility:agency1", path: UNSETTLED, after: true },
    ];
    const settled = [
      { doc: "facility:agency1", path: UNSETTLED, before: true },
    ];

    // Act
    const undoArrival = undoLines(quiet, record(unsettled), names);
    const undoSettling = undoLines(quiet, record(settled), names);

    // Assert
    expect(undoArrival).toEqual([
      {
        icon: "facility",
        key: "settled",
        data: { facility: "Inquisitive Agency" },
      },
    ]);
    expect(undoSettling).toEqual([
      {
        icon: "facility",
        key: "unsettled",
        data: { facility: "Inquisitive Agency" },
      },
    ]);
  });
});
