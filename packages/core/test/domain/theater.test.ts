import { describe, expect, it } from "vitest";
import {
  MAX_CONTRIBUTORS,
  REHEARSAL_DAYS,
  dieHolders,
  performanceWins,
  readTheaterAnswer,
  readTheaterChoices,
  theaterDie,
} from "../../src/domain/theater.ts";

describe("the Theater's die", () => {
  it("is a d6, a d8 from level 13 and a d10 from level 17", () => {
    expect(theaterDie(1)).toBe(6);
    expect(theaterDie(12)).toBe(6);
    expect(theaterDie(13)).toBe(8);
    expect(theaterDie(16)).toBe(8);
    expect(theaterDie(17)).toBe(10);
    expect(theaterDie(30)).toBe(10);
    expect(theaterDie(Number.NaN)).toBe(6);
  });

  it("rehearses for 14 days", () => {
    expect(REHEARSAL_DAYS).toBe(14);
  });
});

describe("performanceWins", () => {
  it("needs more successes than failures", () => {
    expect(performanceWins(3, 2)).toBe(true);
    expect(performanceWins(2, 1)).toBe(false);
    expect(performanceWins(1, 1)).toBe(true);
    expect(performanceWins(1, 0)).toBe(false);
    expect(performanceWins(0, 0)).toBe(false);
  });
});

describe("dieHolders", () => {
  it("is the owner and each contributor, once", () => {
    expect(dieHolders("Actor.o", ["Actor.a", "Actor.o", "Actor.b"])).toEqual([
      "Actor.o",
      "Actor.a",
      "Actor.b",
    ]);
  });
});

describe("readTheaterChoices", () => {
  it("reads room choices", () => {
    const read = readTheaterChoices({
      t1: { id: "t1", facilityId: "f1", room: "Theater", turn: 2 },
      t2: { id: "t2", facilityId: "f1", room: "Theater", turn: "x" },
    });
    expect(Object.keys(read)).toEqual(["t1"]);
  });
});

describe("readTheaterAnswer", () => {
  const answer = {
    characterUuid: "Actor.owner1",
    choiceId: "t1",
    contributors: ["Actor.a1", "Actor.b1"],
    successes: 2,
  };

  it("reads a well-formed answer, contributors once each", () => {
    expect(readTheaterAnswer(answer)).toEqual(answer);
    expect(
      readTheaterAnswer({
        ...answer,
        contributors: ["Actor.a1", "Actor.a1"],
        successes: 1,
      })?.contributors,
    ).toEqual(["Actor.a1"]);
  });

  it("refuses more successes than contributors, or a broken list", () => {
    expect(readTheaterAnswer({ ...answer, successes: 3 })).toBeUndefined();
    expect(readTheaterAnswer({ ...answer, successes: -1 })).toBeUndefined();
    expect(readTheaterAnswer({ ...answer, successes: 1.5 })).toBeUndefined();
    expect(readTheaterAnswer({ ...answer, contributors: [] })).toBeUndefined();
    expect(
      readTheaterAnswer({ ...answer, contributors: ["Item.x1"] }),
    ).toBeUndefined();
    const many = Array.from(
      { length: MAX_CONTRIBUTORS + 1 },
      (_, i) => `Actor.a${String(i)}`,
    );
    expect(
      readTheaterAnswer({ ...answer, contributors: many, successes: 0 }),
    ).toBeUndefined();
    expect(readTheaterAnswer("x")).toBeUndefined();
  });

  it("counts successes against the distinct contributors", () => {
    expect(
      readTheaterAnswer({
        ...answer,
        contributors: ["Actor.a1", "Actor.a1"],
        successes: 2,
      }),
    ).toBeUndefined();
  });
});
