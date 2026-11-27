import { describe, expect, it } from "vitest";
import { recordTurn, START_TURN } from "../../src/domain/turns.ts";

describe("recordTurn", () => {
  it("counts the first turn", () => {
    const { state, isNew } = recordTurn(START_TURN, 1000);

    expect(isNew).toBe(true);
    expect(state).toEqual({ index: 1, lastTurnAt: 1000 });
  });

  it("ignores a second call at the same world time", () => {
    // Arrange: several modules advance the same turn
    const first = recordTurn(START_TURN, 1000).state;

    // Act
    const again = recordTurn(first, 1000);

    // Assert
    expect(again.isNew).toBe(false);
    expect(again.state).toBe(first);
  });

  it("counts a later turn", () => {
    const first = recordTurn(START_TURN, 1000).state;

    expect(recordTurn(first, 1000 + 604800).state).toEqual({
      index: 2,
      lastTurnAt: 605800,
    });
  });
});
