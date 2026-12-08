import { describe, expect, it } from "vitest";
import { planDeposit, readCoinRequest } from "../../src/domain/deposit.ts";
import { EMPTY_COINS } from "../../src/domain/money.ts";

const held = { pp: 1, gp: 50, ep: 0, sp: 4, cp: 9 };
const purse = { ...EMPTY_COINS, gp: 10 };

describe("planDeposit", () => {
  it("moves the coins asked for from the character to the purse", () => {
    // Arrange
    const request = { gp: 20, sp: 4 };

    // Act
    const plan = planDeposit({ held, purse }, request);

    // Assert
    expect(plan).toEqual({
      kind: "ok",
      amount: { ...EMPTY_COINS, gp: 20, sp: 4 },
      held: { pp: 1, gp: 30, ep: 0, sp: 0, cp: 9 },
      purse: { ...EMPTY_COINS, gp: 30, sp: 4 },
    });
  });

  it("reads counts typed into a form", () => {
    const plan = planDeposit({ held, purse }, { pp: "1", gp: "", cp: " 9 " });

    expect(plan).toMatchObject({
      kind: "ok",
      amount: { ...EMPTY_COINS, pp: 1, cp: 9 },
    });
  });

  it("refuses a deposit of nothing", () => {
    expect(planDeposit({ held, purse }, {})).toEqual({
      kind: "refused",
      reason: "empty",
    });
  });

  it.each([-1, 1.5, Number.NaN, "abc", "-2", true, {}])(
    "refuses a count that isn't a whole number of zero or more: %s",
    (gp) => {
      expect(planDeposit({ held, purse }, { gp })).toEqual({
        kind: "refused",
        reason: "invalid",
      });
    },
  );

  it("refuses more of a coin than the character holds", () => {
    expect(planDeposit({ held, purse }, { gp: 51 })).toEqual({
      kind: "refused",
      reason: "too-much",
    });
  });

  it("leaves the wallets it was given unchanged", () => {
    const before = { ...held };

    planDeposit({ held, purse }, { gp: 5 });

    expect(held).toEqual(before);
  });
});

describe("readCoinRequest", () => {
  it("reads counts by denomination, as numbers or short text", () => {
    expect(readCoinRequest({ gp: "50", sp: 0 })).toEqual({ gp: "50", sp: 0 });
  });

  it.each([
    null,
    "5",
    [],
    { gp: {} },
    { gold: 5 },
    { gp: "1".repeat(20) },
    { gp: true },
  ])("refuses %j", (raw) => {
    expect(readCoinRequest(raw)).toBeUndefined();
  });
});
