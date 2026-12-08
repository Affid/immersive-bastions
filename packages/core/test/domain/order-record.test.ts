import { describe, expect, it } from "vitest";
import {
  matchesRecord,
  MAX_RECORDS,
  readOrderRecord,
  readOrderRecords,
  recordFor,
  type OrderRecord,
} from "../../src/domain/order-record.ts";
import { isRunning, type RoomOrder } from "../../src/domain/room-order.ts";

const SWORD = "Compendium.dnd5e.items.Item.sword";

function room(changes: Partial<RoomOrder> = {}): RoomOrder {
  return {
    order: "craft",
    days: 10,
    craftItem: SWORD,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    special: true,
    trade: null,
    ...changes,
  };
}

function record(changes: Partial<OrderRecord> = {}): OrderRecord {
  return {
    ...recordFor(room(), {
      entryId: "entry1",
      costGp: 50,
      recruit: null,
      issuedAt: 1000,
      by: "user1",
    }),
    ...changes,
  };
}

describe("isRunning", () => {
  it("is true while the room has an order with days to go", () => {
    expect(isRunning(room())).toBe(true);
  });

  it("is false for an idle room or an order without days", () => {
    expect(isRunning(room({ order: "" }))).toBe(false);
    expect(isRunning(room({ days: 0 }))).toBe(false);
  });
});

describe("recordFor", () => {
  it("keeps what the room runs and what the GM decided", () => {
    expect(record()).toEqual({
      entryId: "entry1",
      order: "craft",
      craftItem: SWORD,
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      trade: null,
      days: 10,
      costGp: 50,
      recruit: null,
      note: null,
      trainer: null,
      beneficiary: null,
      issuedAt: 1000,
      by: "user1",
    });
  });
});

describe("matchesRecord", () => {
  it("matches the room it was made from", () => {
    expect(matchesRecord(record(), room())).toBe(true);
  });

  it("fails when the order changed", () => {
    expect(matchesRecord(record(), room({ order: "harvest" }))).toBe(false);
  });

  it("fails when a craft's item or quantity changed", () => {
    expect(matchesRecord(record(), room({ craftItem: "Item.other" }))).toBe(
      false,
    );
    expect(matchesRecord(record(), room({ quantity: 5 }))).toBe(false);
  });

  it("fails when the days were cut, not when they grew", () => {
    expect(matchesRecord(record(), room({ days: 3 }))).toBe(false);
    expect(matchesRecord(record(), room({ days: 30 }))).toBe(true);
  });

  it("ignores the craft item for orders that don't craft", () => {
    const research = room({ order: "research" });
    const kept = record({ order: "research" });
    expect(matchesRecord(kept, { ...research, craftItem: "Item.x" })).toBe(
      true,
    );
  });

  it("compares a build's size only for builds", () => {
    const build = room({ order: "build", buildingSize: "roomy" });
    const kept = recordFor(build, {
      entryId: null,
      costGp: 1000,
      recruit: null,
      issuedAt: 0,
      by: "u",
    });
    expect(matchesRecord(kept, build)).toBe(true);
    expect(matchesRecord(kept, { ...build, buildingSize: "cramped" })).toBe(
      false,
    );
  });

  it("compares the facility's size only for an enlarge", () => {
    const enlarge = room({ order: "enlarge", size: "roomy" });
    const kept = recordFor(enlarge, {
      entryId: "e",
      costGp: 2000,
      recruit: null,
      issuedAt: 0,
      by: "u",
    });
    expect(matchesRecord(kept, enlarge)).toBe(true);
    expect(matchesRecord(kept, { ...enlarge, size: "vast" })).toBe(false);
    expect(matchesRecord(record(), room({ size: "vast" }))).toBe(true);
  });

  it("compares a trade's pending deal, creatures in any order", () => {
    const deal = {
      operation: "buy" as const,
      value: 40,
      creatures: ["Actor.a", "Actor.b"],
      stocked: false,
    };
    const trading = room({ order: "trade", trade: deal });
    const kept = recordFor(trading, {
      entryId: "e",
      costGp: 40,
      recruit: null,
      issuedAt: 0,
      by: "u",
    });
    const swapped = { ...deal, creatures: ["Actor.b", "Actor.a"] };
    expect(matchesRecord(kept, { ...trading, trade: swapped })).toBe(true);
    const dearer = { ...deal, value: 4000 };
    expect(matchesRecord(kept, { ...trading, trade: dearer })).toBe(false);
    const more = { ...deal, creatures: ["Actor.a", "Actor.b", "Actor.c"] };
    expect(matchesRecord(kept, { ...trading, trade: more })).toBe(false);
    expect(matchesRecord(kept, { ...trading, trade: null })).toBe(false);
  });
});

describe("readOrderRecord", () => {
  it("reads back a record it wrote", () => {
    expect(readOrderRecord(record())).toEqual(record());
  });

  it("reads a facility without a size", () => {
    expect(readOrderRecord(record({ size: "" }))?.size).toBe("");
  });

  it("reads a recruit choice and a trade", () => {
    const kept = record({
      order: "recruit",
      recruit: {
        kind: "creature",
        sourceUuid: "Compendium.dnd5e.monsters.Actor.wolf",
        name: "Wolf",
        size: "med",
        cr: 0.25,
      },
      trade: { operation: "sell", value: 3, creatures: [], stocked: false },
    });
    expect(readOrderRecord(kept)).toEqual(kept);
  });

  it.each([
    ["no object", null],
    ["a list", []],
    ["a bad entry id", { ...record(), entryId: "a b" }],
    ["a bad order", { ...record(), order: "Craft!" }],
    ["a bad item", { ...record(), craftItem: "javascript:x" }],
    ["a negative cost", { ...record(), costGp: -1 }],
    ["a huge cost", { ...record(), costGp: 1e12 }],
    ["fractional days", { ...record(), days: 1.5 }],
    ["a bad quantity", { ...record(), quantity: 0 }],
    ["a bad size", { ...record(), buildingSize: "HUGE" }],
    ["a bad facility size", { ...record(), size: "HUGE" }],
    ["no facility size", { ...record(), size: undefined }],
    ["a bad time", { ...record(), issuedAt: Number.NaN }],
    ["a bad user", { ...record(), by: "" }],
    ["a bad recruit", { ...record(), recruit: { kind: "dragon" } }],
    ["a bad trade", { ...record(), trade: { operation: "steal" } }],
    [
      "too many creatures",
      {
        ...record(),
        trade: {
          operation: "buy",
          value: 1,
          creatures: Array.from({ length: 21 }, (_, i) => `Actor.c${i}`),
          stocked: false,
        },
      },
    ],
  ])("refuses %s", (_label, raw) => {
    expect(readOrderRecord(raw)).toBeUndefined();
  });
});

describe("readOrderRecords", () => {
  it("keeps good records by facility id and drops broken ones", () => {
    const raw = { fac1: record(), fac2: { order: 3 }, "bad id": record() };
    expect(readOrderRecords(raw)).toEqual({ fac1: record() });
  });

  it("reads nothing from something that isn't an object", () => {
    expect(readOrderRecords("x")).toEqual({});
    expect(readOrderRecords(undefined)).toEqual({});
  });

  it("reads at most a bounded number of rooms", () => {
    const raw = Object.fromEntries(
      Array.from({ length: MAX_RECORDS + 5 }, (_, i) => [`f${i}`, record()]),
    );
    expect(Object.keys(readOrderRecords(raw))).toHaveLength(MAX_RECORDS);
  });
});

describe("a research note in the record", () => {
  const research = room({ order: "research", craftItem: null });
  const extra = {
    entryId: null,
    costGp: 0,
    recruit: null,
    issuedAt: 1000,
    by: "user1",
  };

  it("keeps the note the GM's client copied, and reads it back", () => {
    // Arrange
    const kept = recordFor(research, {
      ...extra,
      note: { kind: "lore", topic: "The Crown of Horns" },
    });

    // Act
    const read = readOrderRecord(kept);

    // Assert
    expect(read?.note).toEqual({ kind: "lore", topic: "The Crown of Horns" });
  });

  it("reads a record written before notes existed as having none", () => {
    // Arrange
    const old = Object.fromEntries(
      Object.entries(recordFor(research, extra)).filter(([k]) => k !== "note"),
    );

    // Act
    const read = readOrderRecord(old);

    // Assert
    expect(read?.note).toBeNull();
  });

  it("refuses a record with a broken note", () => {
    const broken = { ...recordFor(research, extra), note: { kind: "lore" } };
    expect(readOrderRecord(broken)).toBeUndefined();
  });
});

describe("a trainer in the record", () => {
  const empower = room({ order: "empower", craftItem: null });
  const extra = {
    entryId: null,
    costGp: 0,
    recruit: null,
    issuedAt: 1000,
    by: "user1",
  };

  it("keeps the trainer recorded with an Empower order", () => {
    const kept = recordFor(empower, { ...extra, trainer: "weapon" });
    expect(readOrderRecord(kept)?.trainer).toBe("weapon");
  });

  it("reads none from older records, and refuses an unknown trainer", () => {
    const old = Object.fromEntries(
      Object.entries(recordFor(empower, extra)).filter(
        ([k]) => k !== "trainer",
      ),
    );
    expect(readOrderRecord(old)?.trainer).toBeNull();
    expect(
      readOrderRecord({ ...recordFor(empower, extra), trainer: "magic" }),
    ).toBeUndefined();
  });
});

describe("a beneficiary in the record", () => {
  const empower = room({ order: "empower", craftItem: null });
  const extra = {
    entryId: null,
    costGp: 0,
    recruit: null,
    issuedAt: 1000,
    by: "user1",
  };

  it("keeps the Sanctum's beneficiary recorded with an Empower order", () => {
    const kept = recordFor(empower, { ...extra, beneficiary: "Actor.friend1" });
    expect(readOrderRecord(kept)?.beneficiary).toBe("Actor.friend1");
    expect(readOrderRecord(recordFor(empower, extra))?.beneficiary).toBeNull();
  });

  it("reads none from older records, and refuses a broken one", () => {
    const old = Object.fromEntries(
      Object.entries(recordFor(empower, extra)).filter(
        ([k]) => k !== "beneficiary",
      ),
    );
    expect(readOrderRecord(old)?.beneficiary).toBeNull();
    expect(
      readOrderRecord({
        ...recordFor(empower, extra),
        beneficiary: "Item.x1",
      }),
    ).toBeUndefined();
  });
});

describe("what a cancel and a lock need from the record", () => {
  it("keeps the lock, the card, the bastion turn and a Garden's types", () => {
    // Arrange
    const kept = recordFor(room({ order: "change" }), {
      entryId: null,
      costGp: 0,
      recruit: null,
      issuedAt: 1000,
      by: "user1",
      lockedAt: 2000,
      messageId: "card1",
      turn: 3,
      gardenBefore: ["herb"],
    });

    // Act
    const read = readOrderRecord(kept);

    // Assert
    expect(read).toMatchObject({
      lockedAt: 2000,
      messageId: "card1",
      turn: 3,
      gardenBefore: ["herb"],
    });
  });

  it("reads an older record as open, with no card, turn or types", () => {
    const read = readOrderRecord(record());

    expect(read).toBeDefined();
    expect(read?.lockedAt).toBeUndefined();
    expect(read?.messageId).toBeUndefined();
    expect(read?.turn).toBeUndefined();
    expect(read?.gardenBefore).toBeUndefined();
  });

  it("reads a lock written as null as open", () => {
    expect(readOrderRecord({ ...record(), lockedAt: null })?.lockedAt).toBe(
      undefined,
    );
  });

  it.each([
    ["a bad lock time", { lockedAt: "soon" }],
    ["an endless lock time", { lockedAt: Number.POSITIVE_INFINITY }],
    ["a bad card id", { messageId: "a b" }],
    ["a bad turn", { turn: -1 }],
    ["an unknown Garden type", { gardenBefore: ["roses"] }],
    ["too many Garden types", { gardenBefore: ["herb", "food", "herb"] }],
    ["Garden types that aren't a list", { gardenBefore: "herb" }],
  ])("refuses %s", (_label, changes) => {
    expect(readOrderRecord({ ...record(), ...changes })).toBeUndefined();
  });
});
