import { describe, expect, it } from "vitest";
import {
  creditCopper,
  deductFromPurses,
  EMPTY_COINS,
  planDeduction,
  toCopper,
  type Coins,
} from "../../src/domain/money.ts";

const coins = (partial: Partial<Coins>): Coins => ({
  ...EMPTY_COINS,
  ...partial,
});

describe("toCopper", () => {
  it("adds every denomination at its copper value", () => {
    expect(toCopper(coins({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 }))).toBe(
      1000 + 200 + 50 + 30 + 4,
    );
  });
});

describe("planDeduction", () => {
  it("pays with exact coins, largest first", () => {
    // Arrange
    const purse = coins({ gp: 10, sp: 5 });

    // Act
    const left = planDeduction(purse, 350);

    // Assert
    expect(left).toEqual(coins({ gp: 7, sp: 0 }));
  });

  it("breaks the smallest coin that covers the rest and returns change", () => {
    // Arrange: 5 gp due, only a platinum piece
    const purse = coins({ pp: 1 });

    // Act
    const left = planDeduction(purse, 500);

    // Assert: 1 pp = 10 gp, so 5 gp change
    expect(left).toEqual(coins({ gp: 5 }));
  });

  it("gives change in gold, silver and copper only", () => {
    // Arrange: 3 cp due from one gold piece
    const purse = coins({ gp: 1 });

    // Act
    const left = planDeduction(purse, 3);

    // Assert: 97 cp change = 9 sp 7 cp
    expect(left).toEqual(coins({ sp: 9, cp: 7 }));
  });

  it("leaves coins it doesn't need untouched", () => {
    const purse = coins({ pp: 2, gp: 3, cp: 50 });

    const left = planDeduction(purse, 300);

    expect(left).toEqual(coins({ pp: 2, gp: 0, cp: 50 }));
  });

  it("refuses an amount larger than the purse", () => {
    expect(() => planDeduction(coins({ gp: 1 }), 101)).toThrow(
      "Not enough money",
    );
  });

  it("refuses a negative or fractional amount", () => {
    expect(() => planDeduction(coins({ gp: 1 }), -1)).toThrow(RangeError);
    expect(() => planDeduction(coins({ gp: 1 }), 1.5)).toThrow(RangeError);
  });

  it("does not change the purse it was given", () => {
    const purse = Object.freeze(coins({ gp: 5 }));

    planDeduction(purse, 100);

    expect(purse).toEqual(coins({ gp: 5 }));
  });
});

describe("deductFromPurses", () => {
  it("takes from the first purse before the next", () => {
    // Arrange
    const purses = [
      { id: "hero", coins: coins({ gp: 3 }) },
      { id: "bastion", coins: coins({ gp: 10 }) },
    ];

    // Act
    const plan = deductFromPurses(purses, 500);

    // Assert
    expect(plan).toEqual([
      { id: "hero", coins: coins({ gp: 0 }), paidCopper: 300 },
      { id: "bastion", coins: coins({ gp: 8 }), paidCopper: 200 },
    ]);
  });

  it("leaves later purses out when the first covers it", () => {
    const plan = deductFromPurses(
      [
        { id: "hero", coins: coins({ gp: 9 }) },
        { id: "bastion", coins: coins({ gp: 10 }) },
      ],
      100,
    );

    expect(plan).toEqual([
      { id: "hero", coins: coins({ gp: 8 }), paidCopper: 100 },
    ]);
  });

  it("returns undefined when all purses together fall short", () => {
    expect(
      deductFromPurses([{ id: "hero", coins: coins({ gp: 1 }) }], 200),
    ).toBeUndefined();
  });

  it("pays nothing for a free order", () => {
    expect(deductFromPurses([{ id: "hero", coins: EMPTY_COINS }], 0)).toEqual(
      [],
    );
  });
});

describe("creditCopper", () => {
  it("adds copper as gold, silver and copper", () => {
    expect(creditCopper(coins({ gp: 1, pp: 2 }), 1234)).toEqual(
      coins({ pp: 2, gp: 13, sp: 3, cp: 4 }),
    );
  });

  it("refuses a negative or fractional amount", () => {
    expect(() => creditCopper(EMPTY_COINS, -1)).toThrow(RangeError);
    expect(() => creditCopper(EMPTY_COINS, 0.5)).toThrow(RangeError);
  });
});
