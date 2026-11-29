import { describe, expect, it } from "vitest";
import {
  bookSlots,
  canChangeDrinks,
  canSaveBooks,
  drinkSlots,
  readBooks,
  readDrinks,
  readTrainer,
} from "../../src/domain/modes.ts";

describe("readTrainer", () => {
  it("reads the four trainers and nothing else", () => {
    expect(readTrainer("battle")).toBe("battle");
    expect(readTrainer("weapon")).toBe("weapon");
    expect(readTrainer("magic")).toBeUndefined();
    expect(readTrainer("constructor")).toBeUndefined();
    expect(readTrainer(5)).toBeUndefined();
  });
});

describe("slots by size", () => {
  it("gives a Vast Pub two drinks and a Vast Archive three books", () => {
    expect(drinkSlots("roomy")).toBe(1);
    expect(drinkSlots("vast")).toBe(2);
    expect(bookSlots("roomy")).toBe(1);
    expect(bookSlots("vast")).toBe(3);
  });
});

describe("readDrinks", () => {
  it("reads the drinks on tap and the turn they were set", () => {
    expect(readDrinks({ value: ["burden"], turn: 3 }, "roomy")).toEqual({
      value: ["burden"],
      turn: 3,
    });
  });

  it("keeps distinct known drinks, at most the room's slots", () => {
    // Arrange
    const raw = {
      value: ["spider", "spider", "beer", "positive", "sterner"],
      turn: 1,
    };

    // Act / Assert
    expect(readDrinks(raw, "vast")?.value).toEqual(["spider", "positive"]);
    expect(readDrinks(raw, "roomy")?.value).toEqual(["spider"]);
  });

  it("reads nothing from broken data", () => {
    expect(readDrinks(null, "roomy")).toBeUndefined();
    expect(readDrinks({ value: "burden", turn: 1 }, "roomy")).toBeUndefined();
    expect(
      readDrinks({ value: ["burden"], turn: -1 }, "roomy"),
    ).toBeUndefined();
    expect(readDrinks({ value: [], turn: 1 }, "roomy")).toBeUndefined();
  });
});

describe("readBooks", () => {
  it("keeps distinct known books, at most the room's slots", () => {
    expect(
      readBooks(["arcana", "arcana", "cooking", "nature"], "vast"),
    ).toEqual(["arcana", "nature"]);
    expect(readBooks(["history", "nature"], "roomy")).toEqual(["history"]);
    expect(readBooks("arcana", "roomy")).toEqual([]);
  });
});

describe("canChangeDrinks", () => {
  it("lets the owner change them once a turn, the GM any time", () => {
    const set = { value: ["burden" as const], turn: 4 };
    expect(canChangeDrinks(undefined, 4, false)).toBe(true);
    expect(canChangeDrinks(set, 4, false)).toBe(false);
    expect(canChangeDrinks(set, 5, false)).toBe(true);
    expect(canChangeDrinks(set, 4, true)).toBe(true);
  });
});

describe("canSaveBooks", () => {
  it("lets the owner add books while slots are free, never drop one", () => {
    expect(canSaveBooks([], ["arcana"], "roomy", false)).toBe(true);
    expect(canSaveBooks(["arcana"], ["history"], "roomy", false)).toBe(false);
    expect(canSaveBooks(["arcana"], ["arcana", "nature"], "vast", false)).toBe(
      true,
    );
    expect(canSaveBooks(["arcana"], ["nature", "history"], "vast", false)).toBe(
      false,
    );
    expect(canSaveBooks(["arcana"], ["history"], "roomy", true)).toBe(true);
  });

  it("refuses more books than slots, even for the GM", () => {
    expect(canSaveBooks([], ["arcana", "nature"], "roomy", true)).toBe(false);
  });
});
