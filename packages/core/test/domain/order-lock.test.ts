import { describe, expect, it } from "vitest";
import {
  isOpenOrder,
  lockedIds,
  lockMaintain,
  maintainOpen,
  openIds,
  ordersThisTurn,
  takeBackMaintain,
} from "../../src/domain/order-lock.ts";
import { recordFor, type OrderRecord } from "../../src/domain/order-record.ts";
import { chooseMaintain, NEW_TURN } from "../../src/domain/turn-mode.ts";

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

describe("an open Maintain", () => {
  it("takes an open Maintain back to an undecided turn", () => {
    const open = chooseMaintain(NEW_TURN, false).record;

    expect(takeBackMaintain(open)).toMatchObject({
      mode: "undecided",
      eventRolled: false,
    });
  });

  it("can't take Maintain back once its event is rolled", () => {
    const rolled = chooseMaintain(NEW_TURN).record;

    expect(takeBackMaintain(rolled)).toBeUndefined();
    expect(takeBackMaintain(NEW_TURN)).toBeUndefined();
  });

  it("rolls an open Maintain's event when it locks, once", () => {
    // Arrange
    const open = chooseMaintain(NEW_TURN, false).record;

    // Act
    const locked = lockMaintain(open);

    // Assert
    expect(locked).toMatchObject({ mode: "maintain", eventRolled: true });
    expect(lockMaintain(locked ?? NEW_TURN)).toBeUndefined();
    expect(lockMaintain(NEW_TURN)).toBeUndefined();
  });
});
