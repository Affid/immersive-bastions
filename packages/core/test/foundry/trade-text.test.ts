import { afterEach, describe, expect, it, vi } from "vitest";
import { tradeLines } from "../../src/foundry/trade-text.ts";
import type { FacilitySystem } from "../../src/foundry/types.ts";
import { stubNumberFormat } from "../fakes.ts";

const T = "immersive-bastions.trade";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

const base: FacilitySystem = {
  type: { value: "special", subtype: "storehouse" },
  progress: { value: 0, max: null, order: "", paid: false },
  craft: { item: null, quantity: 1 },
  disabled: false,
};

/** A facility with this trade, running a Trade order when `running`. */
function facility(
  trade: NonNullable<FacilitySystem["trade"]>,
  running = false,
): FacilitySystem {
  return {
    ...base,
    trade,
    progress: running
      ? { value: 2, max: 7, order: "trade", paid: true }
      : base.progress,
  };
}

const NO_PENDING = {
  operation: null,
  value: null,
  creatures: [],
  stocked: false,
};

describe("tradeLines", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names a Storehouse's goods of its limit, and the price it sells at", () => {
    // Act
    const lines = tradeLines(
      facility({
        stock: { stocked: false, value: 120, max: 500 },
        profit: 10,
        pending: NO_PENDING,
      }),
      l,
    );

    // Assert
    expect(lines).toEqual([
      `${T}.goodsProfit{"value":"120","max":"500","profit":"10"}`,
    ]);
  });

  it("writes gold figures with thousands separators", () => {
    // Arrange
    stubNumberFormat();

    // Act
    const lines = tradeLines(
      facility(
        {
          stock: { value: 1500, max: 5000 },
          profit: 0,
          pending: { ...NO_PENDING, operation: "buy", value: 2000 },
        },
        true,
      ),
      l,
    );
    vi.unstubAllGlobals();

    // Assert
    expect(lines).toEqual([
      `${T}.goods{"value":"1,500","max":"5,000"}`,
      `${T}.buying{"value":"2,000"}`,
    ]);
  });

  it("counts empty stock as 0, and leaves out a sale at cost", () => {
    const lines = tradeLines(
      facility({ stock: { value: null, max: 500 }, profit: 0 }),
      l,
    );

    expect(lines).toEqual([`${T}.goods{"value":"0","max":"500"}`]);
  });

  it("counts a Stable's creatures of its places", () => {
    const lines = tradeLines(
      facility({
        creatures: { value: ["Actor.a", "Actor.b"], max: 3 },
        profit: 20,
      }),
      l,
    );

    expect(lines).toEqual([`${T}.creatures{"count":"2","max":"3"}`]);
  });

  it("says a facility without a limit is fully stocked, in dnd5e's words", () => {
    const lines = tradeLines(
      facility({ stock: { stocked: true, value: null, max: null } }),
      l,
    );

    expect(lines).toEqual(["DND5E.FACILITY.Trade.Stocked.Supplement"]);
  });

  it.each([
    [{ operation: "buy", value: 200 }, `${T}.buying{"value":"200"}`],
    [{ operation: "sell", value: 50 }, `${T}.selling{"value":"50"}`],
    [
      { operation: "buy", value: 90, creatures: ["Actor.c"] },
      `${T}.buyingCreatures{"count":"1","value":"90"}`,
    ],
    [
      { operation: "sell", value: null, creatures: ["Actor.c", "Actor.d"] },
      `${T}.sellingCreatures{"count":"2","value":"0"}`,
    ],
    [{ operation: "buy", value: null, stocked: true }, `${T}.buyingStock`],
  ])("says what a running Trade order deals in: %o", (pending, line) => {
    const lines = tradeLines(
      facility({ pending: { ...NO_PENDING, ...pending } }, true),
      l,
    );

    expect(lines).toEqual([line]);
  });

  it("puts the running deal after the stock", () => {
    const lines = tradeLines(
      facility(
        {
          stock: { value: 100, max: 500 },
          profit: 10,
          pending: { ...NO_PENDING, operation: "buy", value: 200 },
        },
        true,
      ),
      l,
    );

    expect(lines).toEqual([
      `${T}.goodsProfit{"value":"100","max":"500","profit":"10"}`,
      `${T}.buying{"value":"200"}`,
    ]);
  });

  it("shows no deal without a running Trade order", () => {
    const pending = { ...NO_PENDING, operation: "buy", value: 200 };
    const other = {
      ...facility({ pending }),
      progress: { value: 1, max: 7, order: "craft", paid: true },
    };
    const done = {
      ...facility({ pending }),
      progress: { value: 0, max: 0, order: "trade", paid: true },
    };

    expect(tradeLines(facility({ pending }), l)).toEqual([]);
    expect(tradeLines(other, l)).toEqual([]);
    expect(tradeLines(done, l)).toEqual([]);
    expect(tradeLines(facility({ pending: NO_PENDING }, true), l)).toEqual([]);
  });

  it("has nothing to say for a facility without trade", () => {
    expect(tradeLines(base, l)).toEqual([]);
    expect(tradeLines(facility({}), l)).toEqual([]);
  });
});
