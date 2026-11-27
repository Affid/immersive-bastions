import { describe, expect, it } from "vitest";
import {
  advanceDays,
  isRepeat,
  isTurnBoundary,
  nextTurn,
  START_TURN,
} from "../../src/domain/turns.ts";

describe("nextTurn", () => {
  it("counts a turn and remembers its world time", () => {
    expect(nextTurn(START_TURN, 1000)).toEqual({ index: 1, lastTurnAt: 1000 });
  });
});

describe("isTurnBoundary", () => {
  it.each([
    [{}, true],
    [{ duration: 7 }, true],
    [{ duration: 14 }, true],
    [{ duration: 0 }, true],
    [{ duration: 1 }, false],
    [{ turn: false }, false],
    [{ turn: false, duration: 7 }, false],
  ])("reads %o as a turn: %s", (call, expected) => {
    expect(isTurnBoundary(call, 7)).toBe(expected);
  });
});

describe("advanceDays", () => {
  it("counts the days the call says", () => {
    expect(advanceDays({ duration: 1 }, 7, true)).toBe(1);
    expect(advanceDays({ duration: 7 }, 7, false)).toBe(7);
  });

  it("follows dnd5e when the call says nothing: a turn, or none with the calendar", () => {
    expect(advanceDays({}, 7, false)).toBe(7);
    expect(advanceDays({}, 7, true)).toBe(0);
  });

  it("never counts less than nothing, or part of a day", () => {
    expect(advanceDays({ duration: -2 }, 7, false)).toBe(0);
    expect(advanceDays({ duration: 2.5 }, 7, false)).toBe(2);
    expect(advanceDays({ duration: Number.NaN }, 7, false)).toBe(0);
  });
});

describe("isRepeat", () => {
  it("treats a second call at the same world time within moments as a repeat", () => {
    expect(isRepeat({ worldTime: 5, at: 1000 }, 5, 1500)).toBe(true);
  });

  it("counts a later advance at the same world time, as in manual mode", () => {
    expect(isRepeat({ worldTime: 5, at: 1000 }, 5, 4000)).toBe(false);
  });

  it("counts an advance at another world time, and the first one", () => {
    expect(isRepeat({ worldTime: 5, at: 1000 }, 6, 1100)).toBe(false);
    expect(isRepeat(undefined, 5, 0)).toBe(false);
  });
});
