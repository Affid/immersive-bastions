import { describe, expect, it } from "vitest";
import { EMPTY_COINS } from "../../src/domain/money.ts";
import { planTakeCoins } from "../../src/domain/take-coins.ts";

const held = { pp: 1, gp: 50, ep: 0, sp: 4, cp: 9 };
const purse = { ...EMPTY_COINS, gp: 10 };

describe("planTakeCoins", () => {
  it("moves the coins asked for from the purse to the character", () => {
    // Arrange
    const request = { gp: "4" };

    // Act
    const plan = planTakeCoins({ held, purse }, request);

    // Assert
    expect(plan).toEqual({
      kind: "ok",
      amount: { ...EMPTY_COINS, gp: 4 },
      held: { ...held, gp: 54 },
      purse: { ...EMPTY_COINS, gp: 6 },
    });
  });

  it("never takes more of a coin than the purse holds", () => {
    expect(planTakeCoins({ held, purse }, { gp: 11 })).toEqual({
      kind: "refused",
      reason: "too-much",
    });
    expect(planTakeCoins({ held, purse }, { pp: 1 })).toEqual({
      kind: "refused",
      reason: "too-much",
    });
  });

  it("refuses nothing or a count that isn't whole", () => {
    expect(planTakeCoins({ held, purse }, {})).toMatchObject({
      reason: "empty",
    });
    expect(planTakeCoins({ held, purse }, { gp: -1 })).toMatchObject({
      reason: "invalid",
    });
  });
});
