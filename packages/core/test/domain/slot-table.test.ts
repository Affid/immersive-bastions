import { describe, expect, it } from "vitest";
import {
  MAX_DEFENDER_SLOTS,
  MAX_HIRELING_SLOTS,
  isSlotSubtype,
  MAX_SLOT_TABLE_ROWS,
  parseSlotField,
  readSlotTable,
  RULES_SLOT_TABLE,
  SLOT_SIZES,
  slotsAfterEnlarge,
  slotTableFromCells,
  type SlotSize,
  type SlotTable,
} from "../../src/domain/slot-table.ts";

const pubVast = { pub: { vast: { hirelings: 4, defenders: null } } };

describe("the rules' slot table", () => {
  it("gives the six facilities that change with size", () => {
    expect(SLOT_SIZES).toEqual(["roomy", "vast"]);
    expect(MAX_HIRELING_SLOTS).toBe(12);
    expect(MAX_DEFENDER_SLOTS).toBe(25);
    expect(MAX_SLOT_TABLE_ROWS).toBe(64);
    expect(RULES_SLOT_TABLE).toEqual({
      archive: {
        roomy: { hirelings: 1, defenders: null },
        vast: { hirelings: 1, defenders: null },
      },
      barrack: {
        roomy: { hirelings: 1, defenders: 12 },
        vast: { hirelings: 1, defenders: 25 },
      },
      garden: {
        roomy: { hirelings: 1, defenders: null },
        vast: { hirelings: 2, defenders: null },
      },
      pub: {
        roomy: { hirelings: 1, defenders: null },
        vast: { hirelings: 4, defenders: null },
      },
      stable: {
        roomy: { hirelings: 1, defenders: null },
        vast: { hirelings: 1, defenders: null },
      },
      workshop: {
        roomy: { hirelings: 3, defenders: null },
        vast: { hirelings: 5, defenders: null },
      },
    });
  });

  it("is frozen down to its cells", () => {
    expect(Object.isFrozen(RULES_SLOT_TABLE)).toBe(true);
    expect(Object.isFrozen(RULES_SLOT_TABLE.pub)).toBe(true);
    expect(Object.isFrozen(RULES_SLOT_TABLE.pub?.vast)).toBe(true);
  });
});

describe("readSlotTable", () => {
  it("has no table for anything but a plain object", () => {
    expect(readSlotTable(undefined)).toBeUndefined();
    expect(readSlotTable(null)).toBeUndefined();
    expect(readSlotTable("pub")).toBeUndefined();
    expect(readSlotTable(5)).toBeUndefined();
    expect(readSlotTable([pubVast])).toBeUndefined();
  });

  it("reads an empty object as a table the GM emptied", () => {
    expect(readSlotTable({})).toEqual({});
  });

  it("reads a sound table as it is, into a new object", () => {
    const raw = Object.freeze({
      barrack: Object.freeze({
        roomy: Object.freeze({ hirelings: 1, defenders: 12 }),
        vast: Object.freeze({ hirelings: 2, defenders: 25 }),
      }),
    });
    const table = readSlotTable(raw);
    expect(table).toEqual(raw);
    expect(table).not.toBe(raw);
    expect(table?.barrack).not.toBe(raw.barrack);
  });

  it("reads the rules' table back unchanged", () => {
    expect(readSlotTable(RULES_SLOT_TABLE)).toEqual(RULES_SLOT_TABLE);
  });

  it("fills an absent count with null and drops other fields", () => {
    expect(
      readSlotTable({ pub: { vast: { hirelings: 4, extra: 1 }, note: "x" } }),
    ).toEqual(pubVast);
  });

  it("accepts the limits of each count", () => {
    expect(
      readSlotTable({ pub: { vast: { hirelings: 12, defenders: 25 } } }),
    ).toEqual({ pub: { vast: { hirelings: 12, defenders: 25 } } });
    expect(
      readSlotTable({ pub: { vast: { hirelings: 0, defenders: 0 } } }),
    ).toEqual({ pub: { vast: { hirelings: 0, defenders: 0 } } });
  });

  it("drops a count out of range or not whole to null", () => {
    const bad: readonly unknown[] = [
      13,
      -1,
      1.5,
      "3",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      true,
    ];
    for (const hirelings of bad) {
      expect(
        readSlotTable({ pub: { vast: { hirelings, defenders: 3 } } }),
      ).toEqual({ pub: { vast: { hirelings: null, defenders: 3 } } });
    }
    expect(
      readSlotTable({ pub: { vast: { hirelings: 2, defenders: 26 } } }),
    ).toEqual({ pub: { vast: { hirelings: 2, defenders: null } } });
  });

  it("keeps a cell or a row of nothing but nulls: an explicit keep", () => {
    const keep = { pub: { vast: { hirelings: null, defenders: null } } };
    expect(readSlotTable(keep)).toEqual(keep);
    expect(readSlotTable({ pub: { vast: { hirelings: "x" } } })).toEqual(keep);
    expect(readSlotTable({ pub: {} })).toEqual({ pub: {} });
  });

  it("drops unknown sizes and cells that aren't objects", () => {
    expect(
      readSlotTable({
        pub: {
          huge: { hirelings: 2 },
          roomy: 3,
          vast: [{ hirelings: 4 }],
        },
      }),
    ).toEqual({ pub: {} });
  });

  it("drops rows with a bad key or a value that isn't an object", () => {
    const raw: unknown = JSON.parse(
      JSON.stringify({
        "": pubVast.pub,
        "1pub": pubVast.pub,
        "a pub": pubVast.pub,
        "pub.x": pubVast.pub,
        ["p".repeat(65)]: pubVast.pub,
        archive: 3,
        garden: null,
        stable: [],
      }).replace("{", `{"__proto__":${JSON.stringify(pubVast.pub)},`),
    );
    expect(readSlotTable(raw)).toEqual({});
  });

  it("accepts keys as dnd5e writes them", () => {
    const row = pubVast.pub;
    expect(
      Object.keys(
        readSlotTable({
          warRoom: row,
          "my-library": row,
          my_forge: row,
          ["p".repeat(64)]: row,
        }) ?? {},
      ),
    ).toEqual(["warRoom", "my-library", "my_forge", "p".repeat(64)]);
  });

  it("keeps at most 64 rows, the first ones", () => {
    const raw = Object.fromEntries(
      Array.from({ length: 70 }, (_, i) => [`f${i}`, pubVast.pub]),
    );
    const keys = Object.keys(readSlotTable(raw) ?? {});
    expect(keys).toHaveLength(64);
    expect(keys[0]).toBe("f0");
    expect(keys).toContain("f63");
    expect(keys).not.toContain("f64");
  });
});

describe("slotsAfterEnlarge", () => {
  it("raises the counts to the table's numbers for the new size", () => {
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "pub", "vast", {
        hirelings: 1,
        defenders: null,
      }),
    ).toEqual({ hirelings: 4 });
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "barrack", "vast", {
        hirelings: 1,
        defenders: 12,
      }),
    ).toEqual({ defenders: 25 });
  });

  it("raises both counts when the table gives both", () => {
    const table: SlotTable = {
      library: { vast: { hirelings: 3, defenders: 2 } },
    };
    expect(
      slotsAfterEnlarge(table, "library", "vast", {
        hirelings: 1,
        defenders: 0,
      }),
    ).toEqual({ hirelings: 3, defenders: 2 });
  });

  it("counts an unset count as none", () => {
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "workshop", "roomy", {
        hirelings: null,
        defenders: null,
      }),
    ).toEqual({ hirelings: 3 });
  });

  it("never lowers a count, nor sets an equal one", () => {
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "workshop", "vast", {
        hirelings: 6,
        defenders: null,
      }),
    ).toEqual({});
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "archive", "vast", {
        hirelings: 1,
        defenders: null,
      }),
    ).toEqual({});
  });

  it("keeps the room's count where the table has none", () => {
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "garden", "vast", {
        hirelings: 1,
        defenders: 4,
      }),
    ).toEqual({ hirelings: 2 });
  });

  it("changes nothing for an unknown subtype or size", () => {
    const current = { hirelings: 0, defenders: 0 };
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "menagerie", "vast", current),
    ).toEqual({});
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "pub", "cramped", current),
    ).toEqual({});
    expect(slotsAfterEnlarge(RULES_SLOT_TABLE, "pub", "huge", current)).toEqual(
      {},
    );
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "constructor", "vast", current),
    ).toEqual({});
    expect(
      slotsAfterEnlarge(RULES_SLOT_TABLE, "toString", "roomy", current),
    ).toEqual({});
    expect(
      slotsAfterEnlarge({ pub: { roomy: pubVast.pub.vast } }, "pub", "vast", {
        hirelings: 0,
        defenders: 0,
      }),
    ).toEqual({});
  });
});

describe("parseSlotField", () => {
  it("reads an empty field as keep", () => {
    expect(parseSlotField("", "hirelings")).toBeNull();
    expect(parseSlotField("   ", "defenders")).toBeNull();
  });

  it("reads a whole number within the kind's range", () => {
    expect(parseSlotField(" 4 ", "hirelings")).toBe(4);
    expect(parseSlotField("0", "hirelings")).toBe(0);
    expect(parseSlotField("12", "hirelings")).toBe(12);
    expect(parseSlotField("25", "defenders")).toBe(25);
  });

  it("refuses a number out of range", () => {
    expect(parseSlotField("13", "hirelings")).toBe("invalid");
    expect(parseSlotField("26", "defenders")).toBe("invalid");
  });

  it("refuses anything that isn't a whole number", () => {
    for (const text of ["-1", "1.5", "abc", "3a", "1e1", "+3", "0x10", "4 5"])
      expect(parseSlotField(text, "defenders")).toBe("invalid");
  });
});

describe("slotTableFromCells", () => {
  it("builds a table from the window's cells", () => {
    expect(
      slotTableFromCells([
        { subtype: "pub", size: "vast", hirelings: 4, defenders: null },
        { subtype: "barrack", size: "roomy", hirelings: 1, defenders: 12 },
        { subtype: "barrack", size: "vast", hirelings: null, defenders: 25 },
      ]),
    ).toEqual({
      pub: { vast: { hirelings: 4, defenders: null } },
      barrack: {
        roomy: { hirelings: 1, defenders: 12 },
        vast: { hirelings: null, defenders: 25 },
      },
    });
  });

  it("leaves out empty cells and the rows they leave empty", () => {
    expect(
      slotTableFromCells([
        { subtype: "pub", size: "roomy", hirelings: null, defenders: null },
        { subtype: "pub", size: "vast", hirelings: 4, defenders: null },
        { subtype: "library", size: "roomy", hirelings: null, defenders: null },
      ]),
    ).toEqual(pubVast);
    expect(slotTableFromCells([])).toEqual({});
  });

  it("rebuilds the rules' table from its cells, leaving them alone", () => {
    const cells = Object.freeze(
      Object.entries(RULES_SLOT_TABLE).flatMap(([subtype, row]) =>
        SLOT_SIZES.map((size: SlotSize) => ({
          subtype,
          size,
          hirelings: row[size]?.hirelings ?? null,
          defenders: row[size]?.defenders ?? null,
        })),
      ),
    );
    expect(slotTableFromCells(cells)).toEqual(RULES_SLOT_TABLE);
  });
});

describe("isSlotSubtype", () => {
  it("accepts subtype keys as dnd5e writes them", () => {
    expect(isSlotSubtype("pub")).toBe(true);
    expect(isSlotSubtype("warRoom")).toBe(true);
    expect(isSlotSubtype("my-room_2")).toBe(true);
  });

  it("refuses keys a table can't store", () => {
    expect(isSlotSubtype("")).toBe(false);
    expect(isSlotSubtype("__proto__")).toBe(false);
    expect(isSlotSubtype("2pub")).toBe(false);
    expect(isSlotSubtype("pub.vast")).toBe(false);
    expect(isSlotSubtype("a".repeat(65))).toBe(false);
  });
});
