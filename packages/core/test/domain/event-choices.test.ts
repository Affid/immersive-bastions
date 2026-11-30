import { describe, expect, it } from "vitest";
import {
  MAX_CHOICES,
  addChoice,
  choiceOf,
  dueChoices,
  gmAnswers,
  readChoices,
  type EventChoice,
} from "../../src/domain/event-choices.ts";

const choice = (overrides: Partial<EventChoice> = {}): EventChoice => ({
  id: "c1",
  kind: "aid",
  turn: 3,
  ...overrides,
});

describe("readChoices", () => {
  it("keeps every well-formed kind", () => {
    // Arrange
    const raw = {
      a: { id: "a", kind: "aid", turn: 1 },
      b: { id: "b", kind: "discovery", turn: 1 },
      c: { id: "c", kind: "opportunity", turn: 2, ledgerId: "e1" },
      d: { id: "d", kind: "bribe", turn: 2, ledgerId: "e2", facilityId: "f1" },
      e: {
        id: "e",
        kind: "peace",
        turn: 2,
        events: ["attack", "treasure"],
      },
    };

    // Act
    const read = readChoices(raw);

    // Assert
    expect(Object.keys(read)).toEqual(["a", "b", "c", "d", "e"]);
    expect(read.e?.events).toEqual(["attack", "treasure"]);
  });

  it("keeps the defenders a Request for Aid counted when it was rolled", () => {
    // Arrange
    const raw = {
      a: { id: "a", kind: "aid", turn: 1, defenders: 3 },
      b: { id: "b", kind: "aid", turn: 1, defenders: 0 },
      c: { id: "c", kind: "aid", turn: 1, defenders: 2.5 },
      d: { id: "d", kind: "discovery", turn: 1, defenders: 3 },
    };

    // Act
    const read = readChoices(raw);

    // Assert
    expect(read.a?.defenders).toBe(3);
    expect(Object.keys(read)).toEqual(["a", "d"]);
    expect(read.d?.defenders).toBeUndefined();
  });

  it("drops entries that are malformed or miss what their kind needs", () => {
    // Arrange
    const raw = {
      noKind: { id: "noKind", turn: 1 },
      badKind: { id: "badKind", kind: "party", turn: 1 },
      badTurn: { id: "badTurn", kind: "aid", turn: -1 },
      fraction: { id: "fraction", kind: "aid", turn: 1.5 },
      wrongKey: { id: "other", kind: "aid", turn: 1 },
      badId: { id: "a b", kind: "aid", turn: 1 },
      noLedger: { id: "noLedger", kind: "opportunity", turn: 1 },
      noRoom: { id: "noRoom", kind: "bribe", turn: 1, ledgerId: "e1" },
      onePeace: { id: "onePeace", kind: "peace", turn: 1, events: ["attack"] },
      badPeace: {
        id: "badPeace",
        kind: "peace",
        turn: 1,
        events: ["attack", "party"],
      },
      badLedger: { id: "badLedger", kind: "aid", turn: 1, ledgerId: 5 },
      text: "not a choice",
    };

    // Act / Assert
    expect(readChoices(raw)).toEqual({});
  });

  it("keeps a held event that changes the bastion, and nothing it doesn't need", () => {
    // Arrange
    const raw = {
      h: { id: "h", kind: "held", turn: 4, event: "attack", defenders: 3 },
    };

    // Act
    const read = readChoices(raw);

    // Assert
    expect(read.h).toEqual({ id: "h", kind: "held", turn: 4, event: "attack" });
  });

  it("drops a held entry without an event that changes the bastion", () => {
    // Arrange
    const raw = {
      none: { id: "none", kind: "held", turn: 1 },
      odd: { id: "odd", kind: "held", turn: 1, event: "party" },
      choice: {
        id: "choice",
        kind: "held",
        turn: 1,
        event: "extraordinary-opportunity",
      },
      calm: { id: "calm", kind: "held", turn: 1, event: "all-is-well" },
    };

    // Act / Assert
    expect(readChoices(raw)).toEqual({});
  });

  it("keeps the event only on a held entry", () => {
    const raw = { a: { id: "a", kind: "aid", turn: 1, event: "attack" } };

    expect(readChoices(raw).a?.event).toBeUndefined();
  });

  it("reads nothing from a value that isn't an object", () => {
    expect(readChoices(undefined)).toEqual({});
    expect(readChoices("x")).toEqual({});
    expect(readChoices(["a"])).toEqual({});
  });

  it(`reads at most ${String(MAX_CHOICES)} choices`, () => {
    // Arrange
    const raw = Object.fromEntries(
      Array.from({ length: MAX_CHOICES + 5 }, (_, i) => [
        `c${String(i)}`,
        { id: `c${String(i)}`, kind: "aid", turn: i },
      ]),
    );

    // Act / Assert
    expect(Object.keys(readChoices(raw))).toHaveLength(MAX_CHOICES);
  });

  it("returns frozen choices", () => {
    const read = readChoices({ a: { id: "a", kind: "aid", turn: 1 } });

    expect(Object.isFrozen(read)).toBe(true);
    expect(Object.isFrozen(read.a)).toBe(true);
  });
});

describe("addChoice", () => {
  it("adds a choice without changing the old set", () => {
    // Arrange
    const before = readChoices({});

    // Act
    const after = addChoice(before, choice());

    // Assert
    expect(after).toEqual({ c1: choice() });
    expect(before).toEqual({});
  });

  it("refuses an id that is taken, or a set that is full", () => {
    // Arrange
    const full = Object.fromEntries(
      Array.from({ length: MAX_CHOICES }, (_, i) => [
        `c${String(i)}`,
        choice({ id: `c${String(i)}` }),
      ]),
    );

    // Act / Assert
    expect(() => addChoice({ c1: choice() }, choice())).toThrow(
      'Event choice "c1" exists',
    );
    expect(() => addChoice(full, choice({ id: "more" }))).toThrow(
      "Too many open event choices",
    );
  });
});

describe("dueChoices", () => {
  it("lists the choices made before the turn that is ending", () => {
    // Arrange
    const choices = {
      old: choice({ id: "old", turn: 2 }),
      now: choice({ id: "now", turn: 3 }),
    };

    // Act
    const due = dueChoices(choices, 3);

    // Assert
    expect(due.map((c) => c.id)).toEqual(["old"]);
  });

  it("never lists a Magical Discovery: it waits until picked", () => {
    const choices = { d: choice({ id: "d", kind: "discovery", turn: 0 }) };

    expect(dueChoices(choices, 9)).toEqual([]);
  });

  it("lists a held event: it applies at its deadline", () => {
    const choices = {
      h: choice({ id: "h", kind: "held", turn: 1, event: "treasure" }),
    };

    expect(dueChoices(choices, 2).map((c) => c.id)).toEqual(["h"]);
  });

  it("lists the oldest first", () => {
    const choices = {
      b: choice({ id: "b", turn: 2 }),
      a: choice({ id: "a", turn: 1 }),
    };

    expect(dueChoices(choices, 5).map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("choiceOf", () => {
  it("finds an open choice by its id", () => {
    const choices = readChoices({ a: { id: "a", kind: "aid", turn: 1 } });

    expect(choiceOf(choices, "a")?.kind).toBe("aid");
  });

  it("finds nothing under a name every object has", () => {
    const choices = readChoices({ a: { id: "a", kind: "aid", turn: 1 } });

    expect(choiceOf(choices, "constructor")).toBeUndefined();
    expect(choiceOf(choices, "toString")).toBeUndefined();
    expect(choiceOf(choices, "nothing")).toBeUndefined();
  });
});

describe("gmAnswers", () => {
  it.each([
    ["held", true],
    ["opportunity", false],
    ["aid", false],
    ["discovery", false],
    ["peace", false],
    ["bribe", false],
  ] as const)("only a GM answers a %s: %s", (kind, gm) => {
    expect(gmAnswers(kind)).toBe(gm);
  });
});
