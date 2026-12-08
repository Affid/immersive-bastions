import { describe, expect, it } from "vitest";
import {
  addEntry,
  createEntry,
  openEntriesFor,
  paidFromPlan,
  transition,
  updateEntry,
  withPaidFrom,
  type Ledger,
} from "../../src/domain/ledger.ts";

const entry = (overrides = {}) =>
  createEntry({
    id: "e1",
    facilityId: "smithy",
    source: "order",
    order: "craft",
    amountGp: 200,
    status: "awaiting",
    createdAt: 100,
    ...overrides,
  });

describe("createEntry", () => {
  it("makes a frozen entry", () => {
    const made = entry();

    expect(made).toMatchObject({ id: "e1", amountGp: 200, status: "awaiting" });
    expect(Object.isFrozen(made)).toBe(true);
  });

  it("refuses a negative or fractional amount", () => {
    expect(() => entry({ amountGp: -1 })).toThrow(RangeError);
    expect(() => entry({ amountGp: 1.5 })).toThrow(RangeError);
  });

  it("only starts an entry as awaiting or locked", () => {
    expect(() => entry({ status: "paid" })).toThrow(
      'A ledger entry can\'t start as "paid"',
    );
  });
});

describe("transition", () => {
  it("pays an awaiting entry, recording who paid and when", () => {
    // Act
    const paid = transition(entry(), "paid", 200, "Actor.hero");

    // Assert
    expect(paid).toMatchObject({
      status: "paid",
      resolvedAt: 200,
      payerUuid: "Actor.hero",
    });
  });

  it.each([
    ["awaiting", "paid"],
    ["awaiting", "waived"],
    ["awaiting", "refunded"],
    ["awaiting", "declined"],
    ["locked", "paid"],
    ["locked", "waived"],
    ["locked", "forfeited"],
    ["awaiting", "cancelled"],
    ["locked", "cancelled"],
    ["paid", "refunded"],
  ] as const)("allows %s to %s", (from, to) => {
    const start =
      from === "paid"
        ? transition(entry(), "paid", 150, "Actor.hero")
        : entry({ status: from });

    expect(transition(start, to, 200).status).toBe(to);
  });

  it.each([
    ["awaiting", "forfeited"],
    ["locked", "refunded"],
    ["waived", "paid"],
    ["forfeited", "paid"],
    ["locked", "declined"],
    ["declined", "paid"],
    ["cancelled", "paid"],
    ["paid", "cancelled"],
  ] as const)("refuses %s to %s", (from, to) => {
    const start =
      from === "waived" || from === "forfeited"
        ? transition(entry({ status: "locked" }), from, 150)
        : from === "declined" || from === "cancelled"
          ? transition(entry(), from, 150)
          : from === "paid"
            ? transition(entry(), from, 150, "Actor.hero")
            : entry({ status: from });

    expect(() => transition(start, to, 200)).toThrow(
      `A ledger entry can't go from "${from}" to "${to}"`,
    );
  });

  it("does not change the entry it was given", () => {
    const start = entry();

    transition(start, "paid", 200, "Actor.hero");

    expect(start.status).toBe("awaiting");
  });
});

describe("a ledger", () => {
  it("adds and updates entries without changing the old ledger", () => {
    // Arrange
    const empty: Ledger = {};

    // Act
    const one = addEntry(empty, entry());
    const two = updateEntry(one, "e1", (e) => transition(e, "paid", 5, "A"));

    // Assert
    expect(empty).toEqual({});
    expect(one.e1?.status).toBe("awaiting");
    expect(two.e1?.status).toBe("paid");
  });

  it("refuses to add an id twice or update a missing one", () => {
    const one = addEntry({}, entry());

    expect(() => addEntry(one, entry())).toThrow('Ledger entry "e1" exists');
    expect(() => updateEntry(one, "nope", (e) => e)).toThrow(
      'No ledger entry "nope"',
    );
  });

  it("lists a facility's open entries, oldest first", () => {
    // Arrange
    let ledger: Ledger = {};
    ledger = addEntry(ledger, entry({ id: "b", createdAt: 20 }));
    ledger = addEntry(ledger, entry({ id: "a", createdAt: 10 }));
    ledger = addEntry(ledger, entry({ id: "other", facilityId: "garden" }));
    ledger = addEntry(ledger, entry({ id: "done", createdAt: 5 }));
    ledger = updateEntry(ledger, "done", (e) => transition(e, "waived", 6));

    // Act
    const open = openEntriesFor(ledger, "smithy");

    // Assert
    expect(open.map((e) => e.id)).toEqual(["a", "b"]);
  });
});

describe("where a payment came from", () => {
  it("splits a plan into the character's copper and the purse's", () => {
    // Arrange: 10 gp from the character, 5 gp from the purse
    const plan = [
      {
        id: "Actor.hero",
        coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
        paidCopper: 1000,
      },
      {
        id: "Actor.bastion",
        coins: { pp: 0, gp: 5, ep: 0, sp: 0, cp: 0 },
        paidCopper: 500,
      },
    ];

    // Act
    const from = paidFromPlan(plan, "Actor.hero");

    // Assert
    expect(from).toEqual({ character: 1000, purse: 500 });
  });

  it("counts nothing from the character when only the purse paid", () => {
    const plan = [
      {
        id: "Actor.bastion",
        coins: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
        paidCopper: 300,
      },
    ];

    expect(paidFromPlan(plan, "Actor.hero")).toEqual({
      character: 0,
      purse: 300,
    });
  });

  it("keeps the split on a frozen copy of the entry", () => {
    const paid = transition(entry(), "paid", 200, "Actor.hero");

    const kept = withPaidFrom(paid, { character: 20000, purse: 0 });

    expect(kept.paidFrom).toEqual({ character: 20000, purse: 0 });
    expect(Object.isFrozen(kept)).toBe(true);
    expect(paid.paidFrom).toBeUndefined();
  });
});
