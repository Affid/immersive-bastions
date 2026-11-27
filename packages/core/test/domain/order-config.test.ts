import { describe, expect, it } from "vitest";
import {
  cleanOrderConfig,
  isQueueable,
} from "../../src/domain/order-config.ts";

describe("isQueueable", () => {
  it.each(["craft", "harvest", "trade", "research", "build", "enlarge"])(
    "queues %s",
    (order) => {
      expect(isQueueable(order)).toBe(true);
    },
  );

  it.each(["maintain", "repair", "", "steal"])("doesn't queue %o", (order) => {
    expect(isQueueable(order)).toBe(false);
  });
});

describe("cleanOrderConfig", () => {
  it("keeps a craft order's costs and item", () => {
    // Arrange: what dnd5e's dialog returns, with its extra keys
    const raw = {
      consume: false,
      costs: { days: 7, gold: 50 },
      craft: { item: "Compendium.dnd5e.items.Item.abc", buyBaseItem: true },
      concentration: { begin: true },
    };

    // Act
    const config = cleanOrderConfig(raw);

    // Assert
    expect(config).toEqual({
      costs: { days: 7, gold: 50 },
      craft: { item: "Compendium.dnd5e.items.Item.abc", buyBaseItem: true },
    });
  });

  it("keeps a harvest's quantity", () => {
    const config = cleanOrderConfig({
      costs: { days: 7, gold: 0 },
      craft: { item: "Item.herb", quantity: 3 },
    });

    expect(config?.craft).toEqual({ item: "Item.herb", quantity: 3 });
  });

  it("reads blank costs as zero, as dnd5e treats them", () => {
    const config = cleanOrderConfig({ costs: { days: null, gold: null } });

    expect(config?.costs).toEqual({ days: 0, gold: 0 });
  });

  it("keeps a trade's choices", () => {
    // Arrange
    const raw = {
      costs: { days: 7, gold: 100 },
      trade: {
        sell: false,
        stock: { value: 100, stocked: true },
        creatures: {
          buy: ["Actor.cow", ""],
          sell: [true, false],
          price: 30,
        },
      },
    };

    // Act
    const config = cleanOrderConfig(raw);

    // Assert
    expect(config?.trade).toEqual({
      sell: false,
      stock: { value: 100, stocked: true },
      creatures: { buy: ["Actor.cow"], sell: [true, false], price: 30 },
    });
  });

  it("keeps a build's size", () => {
    const config = cleanOrderConfig({
      costs: { days: 20, gold: 500 },
      building: { size: "roomy" },
    });

    expect(config?.building).toEqual({ size: "roomy" });
  });

  it.each([
    ["no costs", {}],
    ["a negative cost", { costs: { days: 7, gold: -5 } }],
    ["a fractional cost", { costs: { days: 1.5, gold: 0 } }],
    ["an absurd cost", { costs: { days: 7, gold: 1e12 } }],
    ["a text cost", { costs: { days: "7", gold: 0 } }],
    ["not an object", "craft"],
    ["null", null],
  ])("refuses %s", (_name, raw) => {
    expect(cleanOrderConfig(raw)).toBeUndefined();
  });

  it.each([
    ["a script", { item: "javascript:alert(1)" }],
    ["no item", { quantity: 2 }],
    ["a huge quantity", { item: "Item.x", quantity: 1e9 }],
    ["a zero quantity", { item: "Item.x", quantity: 0 }],
    ["a long uuid", { item: `Item.${"x".repeat(300)}` }],
  ])("refuses a craft with %s", (_name, craft) => {
    expect(
      cleanOrderConfig({ costs: { days: 7, gold: 0 }, craft }),
    ).toBeUndefined();
  });

  it("refuses odd trade and build values", () => {
    const costs = { days: 7, gold: 0 };

    expect(
      cleanOrderConfig({ costs, trade: { stock: { value: -1 } } }),
    ).toBeUndefined();
    expect(
      cleanOrderConfig({
        costs,
        trade: { creatures: { buy: Array(50).fill("Actor.a") } },
      }),
    ).toBeUndefined();
    expect(
      cleanOrderConfig({ costs, building: { size: "<b>huge</b>" } }),
    ).toBeUndefined();
  });

  it("drops trade parts that aren't there", () => {
    const config = cleanOrderConfig({
      costs: { days: 7, gold: 0 },
      trade: { sell: true },
    });

    expect(config?.trade).toEqual({ sell: true });
  });
});
