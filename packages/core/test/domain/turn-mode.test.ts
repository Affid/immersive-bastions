import { describe, expect, it } from "vitest";
import {
  afterOrder,
  chooseMaintain,
  closeTurn,
  NEW_TURN,
  orderRefusal,
  PRESENT,
  type CloseOptions,
} from "../../src/domain/turn-mode.ts";
import { lockMaintain, takeBackMaintain } from "../../src/domain/order-lock.ts";

const BY_THE_BOOK: CloseOptions = {
  autoMaintain: true,
  rollOnAutoMaintain: true,
  neglect: true,
  ownerLevel: 9,
};

describe("orderRefusal", () => {
  it("lets a present owner give orders on an undecided turn", () => {
    expect(orderRefusal(NEW_TURN, PRESENT)).toBeUndefined();
  });

  it("refuses orders on a Maintain turn", () => {
    expect(orderRefusal({ ...NEW_TURN, mode: "maintain" }, PRESENT)).toBe(
      "maintain",
    );
  });

  it("refuses an absent owner who can't reach the hirelings", () => {
    expect(orderRefusal(NEW_TURN, { ...PRESENT, away: true })).toBe("away");
  });

  it("lets an absent owner with Sending give orders", () => {
    expect(
      orderRefusal(NEW_TURN, { ...PRESENT, away: true, canCommunicate: true }),
    ).toBeUndefined();
  });

  it("refuses an owner out of commission", () => {
    expect(orderRefusal(NEW_TURN, { ...PRESENT, outOfCommission: true })).toBe(
      "out-of-commission",
    );
  });
});

describe("afterOrder", () => {
  it("makes it an Orders turn", () => {
    expect(afterOrder(NEW_TURN).mode).toBe("orders");
  });
});

describe("chooseMaintain", () => {
  it("makes it a Maintain turn and rolls the event at once", () => {
    const { record, rollEvent } = chooseMaintain(NEW_TURN);

    expect(record).toMatchObject({ mode: "maintain", eventRolled: true });
    expect(rollEvent).toBe(true);
  });

  it("doesn't roll twice when chosen again", () => {
    const once = chooseMaintain(NEW_TURN).record;

    expect(chooseMaintain(once).rollEvent).toBe(false);
  });

  it("refuses once orders were given this turn", () => {
    expect(() => chooseMaintain(afterOrder(NEW_TURN))).toThrow(
      "Orders were already given this turn",
    );
  });
});

describe("closeTurn", () => {
  it("starts the next turn undecided", () => {
    const { next } = closeTurn(afterOrder(NEW_TURN), PRESENT, BY_THE_BOOK);

    expect(next).toEqual(NEW_TURN);
  });

  it("rolls no event for an Orders turn", () => {
    expect(
      closeTurn(afterOrder(NEW_TURN), PRESENT, BY_THE_BOOK).rollEvent,
    ).toBe(false);
  });

  it("maintains an undecided turn and rolls its event", () => {
    expect(closeTurn(NEW_TURN, PRESENT, BY_THE_BOOK)).toMatchObject({
      maintained: true,
      rollEvent: true,
    });
  });

  it("can maintain an undecided turn without an event roll", () => {
    expect(
      closeTurn(NEW_TURN, PRESENT, {
        ...BY_THE_BOOK,
        rollOnAutoMaintain: false,
      }),
    ).toMatchObject({ maintained: true, rollEvent: false });
  });

  it("leaves an undecided turn alone when auto-Maintain is off", () => {
    expect(
      closeTurn(NEW_TURN, PRESENT, { ...BY_THE_BOOK, autoMaintain: false }),
    ).toMatchObject({ maintained: false, rollEvent: false });
  });

  it("always maintains for an absent owner and rolls the event, as the DMG's example does", () => {
    expect(
      closeTurn(
        NEW_TURN,
        { ...PRESENT, away: true },
        {
          ...BY_THE_BOOK,
          autoMaintain: false,
          rollOnAutoMaintain: false,
        },
      ),
    ).toMatchObject({ maintained: true, rollEvent: true });
  });

  it("doesn't roll again for a Maintain turn that already rolled", () => {
    const maintained = chooseMaintain(NEW_TURN).record;

    expect(closeTurn(maintained, PRESENT, BY_THE_BOOK)).toMatchObject({
      maintained: true,
      rollEvent: false,
    });
  });
});

describe("neglect", () => {
  const out = { ...PRESENT, outOfCommission: true };

  it("counts turns only while the owner is out of commission", () => {
    const first = closeTurn(NEW_TURN, out, BY_THE_BOOK).next;
    const back = closeTurn(first, PRESENT, BY_THE_BOOK).next;

    expect(first.idleTurns).toBe(1);
    expect(back.idleTurns).toBe(0);
  });

  it("warns two turns before the hirelings leave, then abandons", () => {
    // Arrange: a level 3 owner
    const options = { ...BY_THE_BOOK, ownerLevel: 3 };

    // Act
    const one = closeTurn(NEW_TURN, out, options);
    const two = closeTurn(one.next, out, options);
    const three = closeTurn(two.next, out, options);

    // Assert
    expect([one.neglect, two.neglect, three.neglect]).toEqual([
      "warn",
      "warn",
      "abandon",
    ]);
  });

  it("stays quiet when neglect is off", () => {
    const options = { ...BY_THE_BOOK, ownerLevel: 1, neglect: false };

    expect(closeTurn(NEW_TURN, out, options).neglect).toBe("none");
  });
});

describe("Maintain while orders can still change", () => {
  it("chooses Maintain without rolling, so its event waits for the lock", () => {
    // Act
    const { record, rollEvent } = chooseMaintain(NEW_TURN, false);

    // Assert
    expect(record).toMatchObject({ mode: "maintain", eventRolled: false });
    expect(rollEvent).toBe(false);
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
