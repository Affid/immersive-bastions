import { describe, expect, it } from "vitest";
import { summarize } from "../../src/domain/turn-summary.ts";
import { FAC, after, before, coins } from "./turn-fixtures.ts";

describe("summarize", () => {
  it("names the finished orders, what was delivered and the gold", () => {
    // Act
    const entry = summarize(before(), after(), { at: 200, days: 7 });

    // Assert
    expect(entry).toEqual({
      turn: 4,
      at: 200,
      days: 7,
      mode: "orders",
      completed: [{ facilityId: FAC, name: "Smithy", order: "craft" }],
      delivered: [
        { name: "Longsword", quantity: 2 },
        { name: "Rope", quantity: 2 },
      ],
      gold: { in: 30, out: 0 },
    });
  });

  it("counts gold out, in gold pieces, and the event", () => {
    // Arrange
    const now = { ...after(), purse: coins(0), coins: { ...coins(5), sp: 5 } };

    // Act
    const entry = summarize(before(), now, {
      at: 200,
      days: 0,
      event: "treasure",
    });

    // Assert
    expect(entry.gold).toEqual({ in: 1, out: 10 });
    expect(entry.event).toBe("treasure");
  });

  it("marks an event held for a GM from the new choice", () => {
    // Arrange
    const now = after();
    const flags = {
      ...(now.flags as object),
      eventChoices: {
        c1: { id: "c1", kind: "held", event: "attack", turn: 3 },
      },
    };

    // Act
    const entry = summarize(before(), { ...now, flags }, { at: 1, days: 7 });

    // Assert
    expect(entry.event).toBe("attack");
    expect(entry.held).toBe(true);
  });

  it("marks an event held earlier in the turn, at Maintain", () => {
    // Arrange: the choice was made at the GM's turn count 3, this turn.
    const choices = (turn: number) => ({
      c1: { id: "c1", kind: "held", event: "treasure", turn },
    });
    const was = (turn: number) => ({
      ...before(),
      flags: { ...(before().flags as object), eventChoices: choices(turn) },
    });
    const now = {
      ...after(),
      flags: { ...(after().flags as object), eventChoices: choices(3) },
    };
    const older = { ...now, flags: was(2).flags };

    // Act
    const entry = summarize(was(3), now, { at: 1, days: 7 });
    const earlier = summarize(was(2), older, { at: 1, days: 7 });

    // Assert
    expect(entry.event).toBe("treasure");
    expect(entry.held).toBe(true);
    expect(earlier.held).toBeUndefined();
  });

  it("reads an unknown mode as undecided and a turn count of 0", () => {
    // Arrange
    const was = { ...before(), flags: { turnRecord: { mode: "odd" } } };
    const now = { ...after(), gm: {} };

    // Act
    const entry = summarize(was, now, { at: 1, days: 7 });

    // Assert
    expect(entry.mode).toBe("undecided");
    expect(entry.turn).toBe(0);
  });
});
