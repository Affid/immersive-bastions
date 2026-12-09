import { describe, expect, it } from "vitest";
import {
  cancelledEntry,
  cancelRefusal,
  cancelSystemUpdate,
  creditCopper,
  refundByDefault,
  refundSplit,
} from "../../src/domain/order-cancel.ts";
import {
  createEntry,
  transition,
  type LedgerEntry,
} from "../../src/domain/ledger.ts";
import { recordFor, type OrderRecord } from "../../src/domain/order-record.ts";

/** An entry paid with its split kept, as payments.ts keeps it. */
const withPaidFrom = (entry: LedgerEntry, paidFrom: number): LedgerEntry =>
  Object.freeze({ ...entry, paidFrom });

const awaiting = (status: "awaiting" | "locked" = "awaiting"): LedgerEntry =>
  createEntry({
    id: "e1",
    facilityId: "smithy",
    source: "order",
    order: "craft",
    amountGp: 15,
    status,
    createdAt: 100,
  });

const paid = (): LedgerEntry =>
  transition(awaiting(), "paid", 150, "Actor.hero");

function record(changes: Partial<OrderRecord> = {}): OrderRecord {
  return {
    ...recordFor(
      {
        order: "craft",
        days: 10,
        craftItem: "Compendium.dnd5e.items.Item.sword",
        quantity: 1,
        buildingSize: null,
        size: "roomy",
        special: true,
        trade: null,
      },
      { entryId: "e1", costGp: 15, recruit: null, issuedAt: 1, by: "u1" },
    ),
    ...changes,
  };
}

const CLEARED = {
  "system.progress.value": 0,
  "system.progress.max": null,
  "system.progress.order": "",
  "system.progress.paid": false,
};

describe("refundSplit", () => {
  it("gives the coins back where they came from", () => {
    // Arrange: 10 gp from the character, 5 gp from the purse
    const entry = withPaidFrom(paid(), 1000);

    // Act
    const split = refundSplit(entry);

    // Assert
    expect(split).toEqual({ character: 1000, purse: 500 });
  });

  it("puts an entry paid before the split was kept into the purse", () => {
    expect(refundSplit(paid())).toEqual({ character: 0, purse: 1500 });
  });

  it.each([
    ["more than was paid", 2000],
    ["fractional copper", 0.5],
    ["negative copper", -500],
    ["not a number", "lots"],
  ])("puts %s into the purse", (_label, from) => {
    const entry = { ...paid(), paidFrom: from } as unknown as LedgerEntry;

    expect(refundSplit(entry)).toEqual({ character: 0, purse: 1500 });
  });
});

describe("cancelledEntry", () => {
  it("refunds a paid entry", () => {
    expect(cancelledEntry(paid(), true, 300)).toMatchObject({
      status: "refunded",
      resolvedAt: 300,
    });
  });

  it("leaves a paid entry as it is when the GM keeps the money", () => {
    expect(cancelledEntry(paid(), false, 300)).toBeUndefined();
  });

  it.each(["awaiting", "locked"] as const)(
    "cancels an entry still %s",
    (status) => {
      expect(cancelledEntry(awaiting(status), false, 300)?.status).toBe(
        "cancelled",
      );
    },
  );

  it("leaves a settled entry alone", () => {
    const waived = transition(awaiting(), "waived", 200);

    expect(cancelledEntry(waived, true, 300)).toBeUndefined();
  });
});

describe("refundByDefault", () => {
  it("refunds an order that has made no progress", () => {
    expect(refundByDefault(0)).toBe(true);
  });

  it("keeps the money by default once it has", () => {
    expect(refundByDefault(2)).toBe(false);
  });
});

describe("cancelSystemUpdate", () => {
  it("clears the progress as dnd5e's completion does, and a craft", () => {
    expect(cancelSystemUpdate({ order: "craft" })).toEqual({
      ...CLEARED,
      "system.craft.item": null,
    });
  });

  it("clears a harvest's craft too", () => {
    expect(cancelSystemUpdate({ order: "harvest" })).toMatchObject({
      "system.craft.item": null,
    });
  });

  it("only clears the progress of a build, an enlarge or a free order", () => {
    for (const order of ["build", "enlarge", "empower", "recruit"])
      expect(cancelSystemUpdate({ order })).toEqual(CLEARED);
  });

  it("clears a purchase's pending deal", () => {
    expect(
      cancelSystemUpdate({
        order: "trade",
        trade: { operation: "buy", creatures: [] },
      }),
    ).toEqual({
      ...CLEARED,
      "system.trade.pending.operation": null,
      "system.trade.pending.creatures": [],
      "system.trade.pending.value": null,
      "system.trade.pending.stocked": false,
    });
  });

  it("puts sold livestock back with the creatures still there", () => {
    // Act
    const update = cancelSystemUpdate({
      order: "trade",
      trade: { operation: "sell", creatures: ["Actor.cow", "Actor.goat"] },
      creatures: ["Actor.horse"],
    });

    // Assert
    expect(update["system.trade.creatures.value"]).toEqual([
      "Actor.horse",
      "Actor.cow",
      "Actor.goat",
    ]);
    expect(update["system.trade.pending.operation"]).toBeNull();
  });

  it("leaves the livestock alone when a sale sold none", () => {
    const update = cancelSystemUpdate({
      order: "trade",
      trade: { operation: "sell", creatures: [] },
      creatures: ["Actor.horse"],
    });

    expect(update).not.toHaveProperty("system.trade.creatures.value");
  });
});

describe("cancelRefusal", () => {
  const base = {
    isGM: false,
    changeOrders: true,
    running: true,
    record: record(),
  };

  it("lets the owner cancel an open order", () => {
    expect(cancelRefusal(base)).toBeUndefined();
  });

  it("refuses the owner once the order is locked", () => {
    expect(cancelRefusal({ ...base, record: record({ lockedAt: 5 }) })).toBe(
      "locked",
    );
  });

  it("refuses the owner an order with progress, as a record from before locks has", () => {
    expect(cancelRefusal({ ...base, progress: 2 })).toBe("locked");
    expect(cancelRefusal({ ...base, isGM: true, progress: 2 })).toBeUndefined();
  });

  it("refuses the owner an order the GM never recorded", () => {
    const unrecorded = { isGM: false, changeOrders: true, running: true };

    expect(cancelRefusal(unrecorded)).toBe("locked");
  });

  it("refuses the owner when only a GM cancels (setting off)", () => {
    expect(cancelRefusal({ ...base, changeOrders: false })).toBe("gm-only");
  });

  it("refuses an owner who can't reach the hirelings", () => {
    expect(cancelRefusal({ ...base, absent: "away" })).toBe("away");
  });

  it("lets a GM cancel any running order, locked or not recorded", () => {
    expect(
      cancelRefusal({
        isGM: true,
        changeOrders: false,
        running: true,
        record: record({ lockedAt: 5 }),
      }),
    ).toBeUndefined();
    expect(
      cancelRefusal({ isGM: true, changeOrders: true, running: true }),
    ).toBeUndefined();
  });

  it("finds nothing to cancel in an idle room, even with a record left", () => {
    expect(
      cancelRefusal({ isGM: true, changeOrders: true, running: false }),
    ).toBe("missing");
    expect(cancelRefusal({ ...base, running: false })).toBe("missing");
  });
});

describe("creditCopper", () => {
  it("adds copper as gold, silver and copper", () => {
    // Arrange
    const coins = { pp: 2, gp: 1, ep: 0, sp: 0, cp: 0 };

    // Act
    const credited = creditCopper(coins, 1234);

    // Assert
    expect(credited).toEqual({ pp: 2, gp: 13, ep: 0, sp: 3, cp: 4 });
    expect(coins.gp).toBe(1);
  });

  it("refuses a negative or fractional amount", () => {
    const none = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };

    expect(() => creditCopper(none, -1)).toThrow(RangeError);
    expect(() => creditCopper(none, 0.5)).toThrow(RangeError);
  });
});
