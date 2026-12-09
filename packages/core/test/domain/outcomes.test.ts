import { describe, expect, it } from "vitest";
import {
  AMETHYST_DEN,
  HARPER_HIDEOUT,
  ZHENTARIM_STATION,
} from "../../src/domain/faerun-rooms.ts";
import { hasOutcome, outcomeOf } from "../../src/domain/outcomes.ts";
import {
  WINNINGS_TIMES,
  isFreeTrade,
  winningsDice,
  winningsFormula,
} from "../../src/domain/gaming-hall.ts";

describe("outcomeOf", () => {
  it("gives research at the lore rooms its outcome", () => {
    expect(outcomeOf("library", "research")).toBe("research");
    expect(outcomeOf("archive", "research")).toBe("research");
    expect(outcomeOf("trophyRoom", "research")).toBe("research");
    expect(outcomeOf("pub", "research")).toBe("research");
  });

  it("gives research at the Museum and the Inquisitive Agency its outcome", () => {
    expect(outcomeOf("museum", "research")).toBe("research");
    expect(outcomeOf("inquisitive-agency", "research")).toBe("research");
    expect(outcomeOf("museum", "empower")).toBeUndefined();
  });

  it("gives the Gaming Hall's trade its winnings", () => {
    expect(outcomeOf("gamingHall", "trade")).toBe("winnings");
  });

  it("gives the Observatory's and the Theater's Empower their outcomes", () => {
    expect(outcomeOf("observatory", "empower")).toBe("gift");
    expect(outcomeOf("theater", "empower")).toBe("theater");
    expect(outcomeOf("observatory", "research")).toBeUndefined();
  });

  it("gives nothing to other rooms and orders", () => {
    expect(outcomeOf("storehouse", "trade")).toBeUndefined();
    expect(outcomeOf("library", "maintain")).toBeUndefined();
    expect(outcomeOf("constructor", "research")).toBeUndefined();
    expect(hasOutcome("smithy", "craft")).toBe(false);
    expect(hasOutcome("pub", "research")).toBe(true);
  });
});

describe("winningsDice", () => {
  it("follows the four bands of the d100", () => {
    expect(winningsDice(1)).toBe(1);
    expect(winningsDice(50)).toBe(1);
    expect(winningsDice(51)).toBe(2);
    expect(winningsDice(85)).toBe(2);
    expect(winningsDice(86)).toBe(4);
    expect(winningsDice(95)).toBe(4);
    expect(winningsDice(96)).toBe(10);
    expect(winningsDice(100)).toBe(10);
  });

  it("keeps a roll off the table inside it", () => {
    expect(winningsDice(0)).toBe(1);
    expect(winningsDice(250)).toBe(10);
    expect(winningsDice(Number.NaN)).toBe(1);
  });
});

describe("winningsFormula", () => {
  it("rolls the band's d6s times ten", () => {
    expect(WINNINGS_TIMES).toBe(10);
    expect(winningsFormula(63)).toBe("2d6 * 10");
    expect(winningsFormula(99)).toBe("10d6 * 10");
  });
});

describe("isFreeTrade", () => {
  const none = { operation: null, value: null, creatures: [], stocked: false };
  const record = { order: "trade", costGp: 0, trade: none };

  it("is a recorded trade with no gold and no deal", () => {
    expect(isFreeTrade(record)).toBe(true);
    expect(isFreeTrade({ ...record, trade: null })).toBe(true);
  });

  it("is not a costly trade, a deal, another order or no record", () => {
    expect(isFreeTrade({ ...record, costGp: 50 })).toBe(false);
    expect(
      isFreeTrade({ ...record, trade: { ...none, operation: "buy" } }),
    ).toBe(false);
    expect(isFreeTrade({ ...record, trade: { ...none, stocked: true } })).toBe(
      false,
    );
    expect(isFreeTrade({ ...record, trade: { ...none, value: 5 } })).toBe(
      false,
    );
    expect(
      isFreeTrade({ ...record, trade: { ...none, creatures: ["Actor.a"] } }),
    ).toBe(false);
    expect(isFreeTrade({ ...record, order: "research" })).toBe(false);
    expect(isFreeTrade(undefined)).toBe(false);
  });
});

describe("the Training Area's Empower", () => {
  it("has the training outcome", () => {
    expect(outcomeOf("trainingArea", "empower")).toBe("training");
    expect(outcomeOf("meditationChamber", "empower")).toBeUndefined();
  });
});

describe("the Heroes of Faerûn rooms' outcomes", () => {
  it("gives the Amethyst Dragon Den's Empower and the Station's Research theirs", () => {
    expect(outcomeOf(AMETHYST_DEN, "empower")).toBe("den");
    expect(outcomeOf(ZHENTARIM_STATION, "research")).toBe("reconnaissance");
  });

  it("gives the Harper Hideout's Empower the Harper's d2", () => {
    expect(outcomeOf(HARPER_HIDEOUT, "empower")).toBe("harper");
    expect(outcomeOf(HARPER_HIDEOUT, "research")).toBeUndefined();
  });

  it("gives their other orders none", () => {
    expect(outcomeOf(AMETHYST_DEN, "research")).toBeUndefined();
    expect(outcomeOf(ZHENTARIM_STATION, "empower")).toBeUndefined();
    expect(outcomeOf(ZHENTARIM_STATION, "trade")).toBeUndefined();
  });
});
