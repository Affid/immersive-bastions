import { describe, expect, it } from "vitest";
import {
  FLAG,
  MAX_ITEM_RESULTS,
  MAX_PENDING_RECORDS,
  readBastionVisits,
  readItemResults,
  readLedger,
  readPendingValues,
} from "../../src/foundry/flags.ts";
import { FakeActor } from "../fakes.ts";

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

describe("readBastionVisits", () => {
  it("reads a bastion's visits by room, checked", () => {
    // Arrange
    const bastion = new FakeActor({
      type: "group",
      flags: {
        "immersive-bastions": {
          visits: {
            circleRoom000001: { daysLeft: 7 },
            bad: { daysLeft: 3 },
          },
        },
      },
    });

    // Act
    const visits = readBastionVisits(bastion);

    // Assert
    expect(FLAG.visits).toBe("visits");
    expect(visits).toEqual({ circleRoom000001: { daysLeft: 7 } });
    expect(readBastionVisits(new FakeActor({ type: "group" }))).toEqual({});
  });
});

describe("readLedger", () => {
  it("keeps a cancelled entry", () => {
    // Arrange
    const bastion = new FakeActor({
      flags: {
        "immersive-bastions": {
          ledger: {
            e1: {
              id: "e1",
              facilityId: "f1",
              source: "order",
              amountGp: 15,
              status: "cancelled",
              createdAt: 1,
            },
          },
        },
      },
    });

    // Act and assert
    expect(readLedger(bastion).e1?.status).toBe("cancelled");
  });
});
