import { describe, expect, it } from "vitest";
import {
  MAX_CHOICES,
  addChoice,
  choicesSince,
  dueChoices,
  lapseOf,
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
      a: { id: "a", kind: "aid", turn: 1, messageId: "m1" },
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
    expect(read.a?.messageId).toBe("m1");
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
      badMessage: { id: "badMessage", kind: "aid", turn: 1, messageId: 5 },
      text: "not a choice",
    };

    // Act / Assert
    expect(readChoices(raw)).toEqual({});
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

  it("lists the oldest first", () => {
    const choices = {
      b: choice({ id: "b", turn: 2 }),
      a: choice({ id: "a", turn: 1 }),
    };

    expect(dueChoices(choices, 5).map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("choicesSince", () => {
  it("lists the choices made in or after a turn, oldest first", () => {
    // Arrange
    const choices = {
      before: choice({ id: "before", turn: 1 }),
      later: choice({ id: "later", turn: 3 }),
      during: choice({ id: "during", turn: 2 }),
    };

    // Act
    const since = choicesSince(choices, 2);

    // Assert
    expect(since.map((c) => c.id)).toEqual(["during", "later"]);
  });
});

describe("lapseOf", () => {
  it.each([
    ["opportunity", "decline"],
    ["aid", "decline"],
    ["peace", "first"],
    ["bribe", "arrest"],
    ["discovery", undefined],
  ] as const)("a %s left unanswered: %s", (kind, lapse) => {
    expect(lapseOf(kind)).toBe(lapse);
  });
});
