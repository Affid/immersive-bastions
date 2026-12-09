import { describe, expect, it } from "vitest";
import {
  correctionsFor,
  daysAfter,
  enlargeCost,
  ruleCost,
  type CostFacts,
  type FacilitySize,
} from "../../src/domain/order-cost.ts";
import type { RoomOrder, TradeState } from "../../src/domain/room-order.ts";

const SIZES: readonly FacilitySize[] = [
  { key: "cramped", days: 20, gold: 500 },
  { key: "roomy", days: 45, gold: 1000 },
  { key: "vast", days: 125, gold: 3000 },
];

const FACTS: CostFacts = { turnDays: 7, sizes: SIZES };

function room(changes: Partial<RoomOrder> = {}): RoomOrder {
  return {
    order: "craft",
    days: 10,
    craftItem: "Compendium.dnd5e.items.Item.sword",
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    special: true,
    trade: null,
    ...changes,
  };
}

function trade(changes: Partial<TradeState> = {}): TradeState {
  return {
    operation: "buy",
    value: null,
    creatures: [],
    stocked: false,
    ...changes,
  };
}

describe("ruleCost", () => {
  it("prices a craft from dnd5e's craft cost, rounded down", () => {
    const facts = { ...FACTS, craft: { gold: 207.5, days: 12 } };
    expect(ruleCost(room(), facts)).toEqual({
      kind: "priced",
      gold: 207,
      days: 12,
    });
  });

  it("can't price a craft whose item couldn't be read", () => {
    expect(ruleCost(room(), FACTS)).toEqual({ kind: "unpriced", days: 7 });
  });

  it("makes a harvest free, for one turn", () => {
    expect(ruleCost(room({ order: "harvest" }), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
  });

  it("prices a build from the size table", () => {
    const build = room({ order: "build", buildingSize: "vast" });
    expect(ruleCost(build, FACTS)).toEqual({
      kind: "priced",
      gold: 3000,
      days: 125,
    });
  });

  it("can't price a build of an unknown size", () => {
    const build = room({ order: "build", buildingSize: "huge" });
    expect(ruleCost(build, FACTS).kind).toBe("unpriced");
  });

  it("prices an enlarge from the size it grew from", () => {
    const enlarge = room({ order: "enlarge", size: "roomy", special: false });
    expect(ruleCost(enlarge, FACTS)).toEqual({
      kind: "priced",
      gold: 2000,
      days: 80,
    });
  });

  it("makes recruits free unless a creature has a price", () => {
    expect(ruleCost(room({ order: "recruit" }), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
    const priced = { ...FACTS, recruitGp: 250, orderDays: 7 };
    expect(ruleCost(room({ order: "recruit" }), priced)).toEqual({
      kind: "priced",
      gold: 250,
      days: 7,
    });
  });

  it("prices a construct at its own gold, in exactly its own days", () => {
    // Arrange: a Shield Guardian, 63 days for 25,000 GP
    const facts = { ...FACTS, recruitGp: 25000, recruitDays: 63, orderDays: 7 };
    const forge = room({ order: "recruit", days: 70 });

    // Act
    const cost = ruleCost(forge, facts);

    // Assert: set exactly, lower as well as higher
    expect(cost).toEqual({
      kind: "priced",
      gold: 25000,
      days: 63,
      exact: true,
    });
    expect(daysAfter(forge, cost)).toBe(63);
    expect(correctionsFor(forge, cost, facts)).toEqual({ days: 63 });
  });

  it("uses dnd5e's own duration for other orders", () => {
    const facts = { ...FACTS, orderDays: 21 };
    expect(ruleCost(room({ order: "change" }), facts)).toEqual({
      kind: "priced",
      gold: 0,
      days: 21,
    });
    expect(ruleCost(room({ order: "research" }), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
  });
});

describe("ruleCost for trade", () => {
  const trading = (t: TradeState | null): RoomOrder =>
    room({ order: "trade", trade: t });

  it("charges the goods bought", () => {
    expect(ruleCost(trading(trade({ value: 300 })), FACTS)).toEqual({
      kind: "priced",
      gold: 300,
      days: 7,
    });
  });

  it("charges livestock bought at its worth", () => {
    const buy = trading(trade({ value: 1, creatures: ["Actor.a"] }));
    expect(ruleCost(buy, { ...FACTS, livestockGp: 75 })).toEqual({
      kind: "priced",
      gold: 75,
      days: 7,
    });
  });

  it("can't price livestock whose worth couldn't be read", () => {
    const buy = trading(trade({ value: 1, creatures: ["Actor.a"] }));
    expect(ruleCost(buy, FACTS).kind).toBe("unpriced");
  });

  it("charges nothing for a sale", () => {
    const sell = trading(trade({ operation: "sell", value: 900 }));
    expect(ruleCost(sell, FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
  });

  it("leaves Fully Stock to the GM, since dnd5e has no rule for it", () => {
    const stock = trading(trade({ stocked: true }));
    expect(ruleCost(stock, FACTS)).toEqual({ kind: "unpriced", days: 7 });
  });

  it("charges nothing when nothing is pending", () => {
    expect(ruleCost(trading(null), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
    const idle = trading(trade({ operation: null }));
    expect(ruleCost(idle, FACTS).kind).toBe("priced");
  });
});

describe("enlargeCost", () => {
  it("prices a basic room from its size to the next", () => {
    expect(enlargeCost(SIZES, "cramped", false)).toEqual({
      gold: 500,
      days: 25,
    });
  });

  it("prices a special room, already grown, from the size before", () => {
    expect(enlargeCost(SIZES, "vast", true)).toEqual({ gold: 2000, days: 0 });
  });

  it("has no price past the largest or below the smallest size", () => {
    expect(enlargeCost(SIZES, "vast", false)).toBeUndefined();
    expect(enlargeCost(SIZES, "cramped", true)).toBeUndefined();
    expect(enlargeCost(SIZES, "huge", false)).toBeUndefined();
  });
});

describe("correctionsFor", () => {
  it("raises days that are shorter than the rules'", () => {
    const rule = { kind: "priced", gold: 50, days: 12 } as const;
    expect(correctionsFor(room({ days: 1 }), rule, FACTS)).toEqual({
      days: 12,
    });
  });

  it("leaves longer days alone", () => {
    const rule = { kind: "priced", gold: 50, days: 12 } as const;
    expect(correctionsFor(room({ days: 20 }), rule, FACTS)).toEqual({});
  });

  it("lowers a livestock sale price to the creatures' worth", () => {
    const sale = room({
      order: "trade",
      days: 7,
      trade: trade({ operation: "sell", value: 5000, creatures: ["Actor.a"] }),
    });
    const rule = { kind: "priced", gold: 0, days: 7 } as const;
    expect(correctionsFor(sale, rule, { ...FACTS, livestockGp: 40 })).toEqual({
      salePrice: 40,
    });
    expect(correctionsFor(sale, rule, FACTS)).toEqual({ salePrice: 0 });
  });

  it("keeps a sale price at or under the worth", () => {
    const sale = room({
      order: "trade",
      days: 7,
      trade: trade({ operation: "sell", value: 30, creatures: ["Actor.a"] }),
    });
    const rule = { kind: "priced", gold: 0, days: 7 } as const;
    expect(correctionsFor(sale, rule, { ...FACTS, livestockGp: 40 })).toEqual(
      {},
    );
  });

  it("leaves a goods sale to dnd5e, which caps it by the stock", () => {
    const sale = room({
      order: "trade",
      days: 7,
      trade: trade({ operation: "sell", value: 5000 }),
    });
    const rule = { kind: "priced", gold: 0, days: 7 } as const;
    expect(correctionsFor(sale, rule, FACTS)).toEqual({});
  });
});

describe("the Gaming Hall's trade", () => {
  const hall = (t: TradeState | null): RoomOrder =>
    room({ order: "trade", trade: t, freeTrade: true });

  it("costs nothing, even with Fully Stock ticked", () => {
    expect(ruleCost(hall(trade({ stocked: true })), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
    expect(ruleCost(hall(trade({ value: 500 })), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
  });

  it("clears a deal dnd5e saved, and leaves an empty one alone", () => {
    // Arrange
    const deal = hall(trade({ stocked: true }));
    const none = hall(trade({ operation: null }));

    // Act
    const fixDeal = correctionsFor(deal, ruleCost(deal, FACTS), FACTS);
    const fixNone = correctionsFor(none, ruleCost(none, FACTS), FACTS);

    // Assert
    expect(fixDeal.clearTrade).toBe(true);
    expect(fixNone.clearTrade).toBeUndefined();
    expect(
      correctionsFor(hall(null), ruleCost(hall(null), FACTS), FACTS),
    ).not.toHaveProperty("clearTrade");
  });
});

describe("the Theater's rehearsals", () => {
  it("take 14 days for an Empower order, whatever the turn", () => {
    const theater = room({ order: "empower", rehearsal: true });
    expect(ruleCost(theater, FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 14,
    });
    expect(ruleCost(room({ order: "empower" }), FACTS)).toEqual({
      kind: "priced",
      gold: 0,
      days: 7,
    });
  });

  it("raise a shorter room to 14 days", () => {
    const theater = room({ order: "empower", rehearsal: true, days: 7 });
    expect(correctionsFor(theater, ruleCost(theater, FACTS), FACTS)).toEqual({
      days: 14,
    });
  });
});

describe("the books' orders (docs/PLAN.md 8.13)", () => {
  it("price an order at the book's gold and days", () => {
    // Arrange: the Tournament Field's prizes, over word spreading and the event
    const field = room({ order: "empower", book: { gold: 2000, days: 14 } });

    // Act
    const cost = ruleCost(field, FACTS);

    // Assert
    expect(cost).toEqual({ kind: "priced", gold: 2000, days: 14 });
  });

  it("price a recruit at the book's days, whatever dnd5e's are", () => {
    const residence = room({ order: "recruit", book: { gold: 0, days: 14 } });
    expect(ruleCost(residence, { ...FACTS, orderDays: 7 })).toEqual({
      kind: "priced",
      gold: 0,
      days: 14,
    });
  });

  it("raise a shorter order to the book's 14 days", () => {
    const field = room({
      order: "empower",
      days: 7,
      book: { gold: 2000, days: 14 },
    });
    expect(correctionsFor(field, ruleCost(field, FACTS), FACTS)).toEqual({
      days: 14,
    });
  });
});

describe("the Artificer's Forge's crafts (docs/PLAN.md 8.13)", () => {
  it("take half dnd5e's days, rounded up, exactly", () => {
    // Arrange: two hirelings share the work, by the DMG's rule for helpers
    const forge = room({ order: "craft", days: 5, halfDays: true });
    const facts = { ...FACTS, craft: { gold: 200, days: 5 } };

    // Act
    const cost = ruleCost(forge, facts);

    // Assert
    expect(cost).toEqual({ kind: "priced", gold: 200, days: 3, exact: true });
    expect(daysAfter(forge, cost)).toBe(3);
  });
});

describe("the rooms' own recipes (M6 part 4)", () => {
  const halfPrice = { gold: "half-price", days: 7 } as const;

  it("price a poison at dnd5e's craft gold, in exactly 7 days", () => {
    const facts = {
      ...FACTS,
      craft: { gold: 250, days: 50 },
      recipe: halfPrice,
    };
    expect(ruleCost(room({ days: 50 }), facts)).toEqual({
      kind: "priced",
      gold: 250,
      days: 7,
      exact: true,
    });
  });

  it("can't price a half-price recipe whose item couldn't be read", () => {
    expect(ruleCost(room(), { ...FACTS, recipe: halfPrice })).toEqual({
      kind: "unpriced",
      days: 7,
    });
  });

  it("price a fixed recipe at its own gold, whatever dnd5e says", () => {
    const facts = {
      ...FACTS,
      craft: { gold: 12, days: 3 },
      recipe: { gold: 10, days: 7 },
    };
    expect(ruleCost(room(), facts)).toEqual({
      kind: "priced",
      gold: 10,
      days: 7,
      exact: true,
    });
  });

  it("set the room's days exactly, down as well as up", () => {
    const rule = { kind: "priced", gold: 0, days: 7, exact: true } as const;
    expect(correctionsFor(room({ days: 50 }), rule, FACTS)).toEqual({
      days: 7,
    });
    expect(correctionsFor(room({ days: 3 }), rule, FACTS)).toEqual({
      days: 7,
    });
    expect(correctionsFor(room({ days: 7 }), rule, FACTS)).toEqual({});
  });

  it("give the room's days once the rules apply", () => {
    const exact = { kind: "priced", gold: 0, days: 7, exact: true } as const;
    const plain = { kind: "priced", gold: 0, days: 7 } as const;
    expect(daysAfter(room({ days: 50 }), exact)).toBe(7);
    expect(daysAfter(room({ days: 50 }), plain)).toBe(50);
    expect(daysAfter(room({ days: 3 }), plain)).toBe(7);
  });
});

describe("the harvest's number (M6 part 4)", () => {
  const harvest = room({ order: "harvest", quantity: 1 });

  it("sets the quantity to the rules' number", () => {
    const rule = ruleCost(harvest, FACTS);
    expect(
      correctionsFor(harvest, rule, { ...FACTS, harvestQuantity: 100 }),
    ).toEqual({ quantity: 100 });
  });

  it("leaves a quantity that already matches, or a room with no number", () => {
    const rule = ruleCost(harvest, FACTS);
    expect(
      correctionsFor(harvest, rule, { ...FACTS, harvestQuantity: 1 }),
    ).toEqual({});
    expect(correctionsFor(harvest, rule, FACTS)).toEqual({});
  });

  it("only touches harvests", () => {
    const rule = { kind: "priced", gold: 50, days: 10 } as const;
    expect(
      correctionsFor(room(), rule, { ...FACTS, harvestQuantity: 100 }),
    ).toEqual({});
  });
});
