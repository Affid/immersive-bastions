import { describe, expect, it } from "vitest";
import {
  isOpenOrder,
  lockedIds,
  maintainOpen,
  openIds,
  ordersThisTurn,
  readLater,
} from "../../src/domain/order-lock.ts";
import {
  readOrderRecord,
  recordFor,
  type OrderRecord,
} from "../../src/domain/order-record.ts";
import { NEW_TURN } from "../../src/domain/turn-mode.ts";

function record(changes: Partial<OrderRecord> = {}): OrderRecord {
  return {
    ...recordFor(
      {
        order: "craft",
        days: 10,
        craftItem: null,
        quantity: 1,
        buildingSize: null,
        size: "roomy",
        special: true,
        trade: null,
      },
      { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "u1" },
    ),
    ...changes,
  };
}

describe("open and locked orders", () => {
  it("is open from its record until it locks", () => {
    expect(isOpenOrder(record())).toBe(true);
    expect(isOpenOrder(record({ lockedAt: 10 }))).toBe(false);
  });

  it("lists the open records to lock and the locked ones to unlock", () => {
    // Arrange
    const records = {
      smithy: record(),
      garden: record({ lockedAt: 10 }),
      lab: record(),
    };

    // Act and assert
    expect(openIds(records)).toEqual(["smithy", "lab"]);
    expect(lockedIds(records)).toEqual(["garden"]);
  });
});

describe("maintainOpen", () => {
  const maintain = { ...NEW_TURN, mode: "maintain" as const };

  it("is open while its event isn't rolled and owners may change orders", () => {
    expect(maintainOpen(maintain, true)).toBe(true);
  });

  it("is locked once its event is rolled", () => {
    expect(maintainOpen({ ...maintain, eventRolled: true }, true)).toBe(false);
  });

  it("is never open with the setting off, or without Maintain", () => {
    expect(maintainOpen(maintain, false)).toBe(false);
    expect(maintainOpen(NEW_TURN, true)).toBe(false);
  });
});

describe("ordersThisTurn", () => {
  it("finds another order given in this bastion turn", () => {
    const records = { smithy: record({ turn: 4 }), lab: record({ turn: 4 }) };

    expect(ordersThisTurn(records, "smithy", 4)).toBe(true);
  });

  it("ignores orders from an earlier bastion turn", () => {
    const records = { smithy: record({ turn: 4 }), lab: record({ turn: 3 }) };

    expect(ordersThisTurn(records, "smithy", 4)).toBe(false);
  });

  it("counts an older record without a turn as given now", () => {
    const records = { smithy: record({ turn: 4 }), lab: record() };

    expect(ordersThisTurn(records, "smithy", 4)).toBe(true);
  });

  it("finds nothing when the cancelled order was the only one", () => {
    expect(ordersThisTurn({ smithy: record({ turn: 4 }) }, "smithy", 4)).toBe(
      false,
    );
  });
});

describe("a record's lock, card and turn", () => {
  it("reads what was kept at issue", () => {
    expect(
      readLater(record({ lockedAt: 2000, messageId: "card1", turn: 3 })),
    ).toEqual({ lockedAt: 2000, messageId: "card1", turn: 3 });
  });

  it("reads an older record, or none, as open with no card or turn", () => {
    expect(readLater(record())).toEqual({});
    expect(readLater(undefined)).toEqual({});
    expect(readLater("record")).toEqual({});
  });

  it.each([
    ["a lock written as null", { lockedAt: null }],
    ["a bad lock time", { lockedAt: "soon" }],
    ["an endless lock time", { lockedAt: Number.POSITIVE_INFINITY }],
    ["a bad card id", { messageId: "a b" }],
    ["a negative turn", { turn: -1 }],
    ["a turn past the limit", { turn: 1_000_001 }],
    ["a turn that isn't whole", { turn: 1.5 }],
  ])("leaves out %s", (_label, changes) => {
    expect(readLater({ ...record(), ...changes })).toEqual({});
  });

  it("is left out by the entry's reader, which keeps the rest", () => {
    // Arrange
    const stored = record({ lockedAt: 2000, messageId: "card1", turn: 3 });

    // Act
    const read = readOrderRecord(stored);

    // Assert
    expect(read).toMatchObject({ order: "craft", by: "u1" });
    expect(read && "lockedAt" in read).toBe(false);
  });
});
