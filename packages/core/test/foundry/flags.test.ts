import { describe, expect, it } from "vitest";
import {
  MAX_ITEM_RESULTS,
  MAX_PENDING_RECORDS,
  readItemResults,
  readPendingValues,
} from "../../src/foundry/flags.ts";

const SWORD = "Compendium.dnd5e.items.Item.sword";

const record = (n: number) => ({
  order: "craft",
  items: [{ uuid: SWORD, quantity: 1 }],
  gold: n,
  completedAt: n,
  before: { value: 0, max: 7, order: "craft" },
});

describe("readItemResults", () => {
  it("reads at most 50 items", () => {
    const items = Array.from({ length: 60 }, () => ({
      uuid: SWORD,
      quantity: 1,
    }));
    expect(MAX_ITEM_RESULTS).toBe(50);
    expect(readItemResults(items)).toHaveLength(50);
  });
});

describe("readPendingValues", () => {
  it("reads at most 20 delivery records", () => {
    const stored = Object.fromEntries(
      Array.from({ length: 25 }, (_, n) => [`k${String(n)}`, record(n)]),
    );
    const read = readPendingValues(stored);
    expect(MAX_PENDING_RECORDS).toBe(20);
    expect(read).toHaveLength(20);
    expect(read[0]).toMatchObject({ key: "k0", gold: 0 });
  });
});
