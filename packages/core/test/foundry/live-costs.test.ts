import { afterEach, describe, expect, it, vi } from "vitest";
import {
  liveCostLookups,
  livestockPrice,
  readCraftCost,
} from "../../src/foundry/live-costs.ts";
import { fakeWorld } from "../fakes.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readCraftCost", () => {
  it("asks dnd5e's item for its craft cost, rounded down", async () => {
    const getCraftCost = vi.fn(() => Promise.resolve({ gold: 12.5, days: 3 }));
    const item = { system: { getCraftCost } };
    await expect(readCraftCost(item, true)).resolves.toEqual({
      gold: 12,
      days: 3,
    });
    expect(getCraftCost).toHaveBeenCalledWith({ baseItem: "buy" });
  });

  it("gives nothing for an item without a craft cost", async () => {
    await expect(readCraftCost(null, false)).resolves.toBeUndefined();
    await expect(readCraftCost({ system: {} }, false)).resolves.toBeUndefined();
    const odd = { system: { getCraftCost: () => ({ gold: -1, days: 2 }) } };
    await expect(readCraftCost(odd, false)).resolves.toBeUndefined();
  });
});

describe("livestockPrice", () => {
  it("adds each creature's worth and rounds down, as dnd5e does", () => {
    const priced = (gp: unknown) => ({
      system: { attributes: { price: { valueInGP: gp } } },
    });
    expect(livestockPrice([priced(10.5), priced(4), null, priced("x")])).toBe(
      14,
    );
  });
});

describe("liveCostLookups", () => {
  it("reads dnd5e's sizes in order and its own durations", () => {
    vi.stubGlobal("CONFIG", {
      DND5E: {
        facilities: {
          sizes: {
            cramped: { days: 20, value: 500 },
            roomy: { days: 45, value: 1000 },
            broken: { days: "x", value: 1 },
          },
          orders: { change: { duration: 21 }, craft: {} },
        },
      },
    });
    const look = liveCostLookups(fakeWorld().port);
    expect(look.facilitySizes()).toEqual([
      { key: "cramped", days: 20, gold: 500 },
      { key: "roomy", days: 45, gold: 1000 },
    ]);
    expect(look.orderDays("change")).toBe(21);
    expect(look.orderDays("craft")).toBeUndefined();
  });

  it("knows no sizes without dnd5e", () => {
    vi.stubGlobal("CONFIG", {});
    expect(liveCostLookups(fakeWorld().port).facilitySizes()).toEqual([]);
  });

  it("looks items and creatures up through the port", async () => {
    const world = fakeWorld();
    const docs: Record<string, unknown> = {
      "Item.s": { system: { getCraftCost: () => ({ gold: 5, days: 1 }) } },
      "Actor.a": { system: { attributes: { price: { valueInGP: 7 } } } },
    };
    const port = {
      ...world.port,
      fromUuid: (u: string) => Promise.resolve(docs[u] ?? null),
    };
    const look = liveCostLookups(port);
    await expect(look.craftCost("Item.s", false)).resolves.toEqual({
      gold: 5,
      days: 1,
    });
    await expect(look.livestockWorth(["Actor.a", "Actor.gone"])).resolves.toBe(
      7,
    );
  });
});
