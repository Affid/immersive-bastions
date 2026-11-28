import { describe, expect, it } from "vitest";
import { RULES_SLOT_TABLE } from "../../src/domain/slot-table.ts";
import {
  knownFacilityTypes,
  readSlotFields,
  SLOT_KINDS,
  slotFieldName,
  slotTableRows,
  slotTableTexts,
} from "../../src/foundry/slot-table-fields.ts";

const upper = (key: string): string => key.toUpperCase();

describe("slotFieldName", () => {
  it("names a field by subtype, size and kind", () => {
    expect(slotFieldName("pub", "vast", "hirelings")).toBe(
      "pub.vast.hirelings",
    );
    expect(SLOT_KINDS).toEqual(["hirelings", "defenders"]);
  });
});

describe("knownFacilityTypes", () => {
  it("reads dnd5e's special subtypes with their labels localized", () => {
    // Arrange
    const raw = {
      pub: "DND5E.FACILITY.Types.Special.Pub",
      warRoom: { label: "DND5E.FACILITY.Types.Special.WarRoom" },
    };

    // Act
    const types = knownFacilityTypes(raw, upper);

    // Assert
    expect(types).toEqual([
      { key: "pub", label: "DND5E.FACILITY.TYPES.SPECIAL.PUB" },
      { key: "warRoom", label: "DND5E.FACILITY.TYPES.SPECIAL.WARROOM" },
    ]);
  });

  it("leaves out keys the table can't store and labels that aren't text", () => {
    const raw = { "pub.vast": "x", __proto__x: "y", pub: 5, garden: "G" };

    expect(knownFacilityTypes(raw, upper)).toEqual([
      { key: "garden", label: "G" },
    ]);
  });

  it("has none when dnd5e's list isn't there", () => {
    expect(knownFacilityTypes(undefined, upper)).toEqual([]);
    expect(knownFacilityTypes(null, upper)).toEqual([]);
    expect(knownFacilityTypes(["pub"], upper)).toEqual([]);
  });
});

describe("slotTableRows", () => {
  it("adds the table's subtypes dnd5e doesn't list, named by their keys, sorted by label", () => {
    // Arrange
    const known = [
      { key: "workshop", label: "Workshop" },
      { key: "archive", label: "Archive" },
    ];
    const table = { workshop: {}, zoo: {}, bathhouse: {} };

    // Act
    const rows = slotTableRows(known, table);

    // Assert
    expect(rows).toEqual([
      { key: "archive", label: "Archive" },
      { key: "bathhouse", label: "bathhouse" },
      { key: "workshop", label: "Workshop" },
      { key: "zoo", label: "zoo" },
    ]);
  });
});

describe("slotTableTexts", () => {
  it("gives each count as text and leaves out empty cells", () => {
    const texts = slotTableTexts({
      barrack: RULES_SLOT_TABLE.barrack ?? {},
      pub: { vast: { hirelings: 4, defenders: null } },
    });

    expect(texts).toEqual({
      "barrack.roomy.hirelings": "1",
      "barrack.roomy.defenders": "12",
      "barrack.vast.hirelings": "1",
      "barrack.vast.defenders": "25",
      "pub.vast.hirelings": "4",
    });
  });
});

describe("readSlotFields", () => {
  it("reads typed fields into a cell per facility and size", () => {
    // Arrange
    const fields = [
      { name: "pub.roomy.hirelings", value: "" },
      { name: "pub.roomy.defenders", value: " " },
      { name: "pub.vast.hirelings", value: "4" },
      { name: "pub.vast.defenders", value: "0" },
      { name: "barrack.vast.defenders", value: "25" },
    ];

    // Act
    const read = readSlotFields(fields);

    // Assert
    expect(read.invalid).toEqual([]);
    expect(read.cells).toEqual([
      { subtype: "pub", size: "roomy", hirelings: null, defenders: null },
      { subtype: "pub", size: "vast", hirelings: 4, defenders: 0 },
      { subtype: "barrack", size: "vast", hirelings: null, defenders: 25 },
    ]);
  });

  it("names every field that isn't a count in its range", () => {
    const read = readSlotFields([
      { name: "pub.vast.hirelings", value: "13" },
      { name: "pub.vast.defenders", value: "25" },
      { name: "barrack.vast.defenders", value: "26" },
      { name: "barrack.roomy.hirelings", value: "1.5" },
      { name: "garden.roomy.hirelings", value: "-1" },
    ]);

    expect(read.invalid).toEqual([
      "pub.vast.hirelings",
      "barrack.vast.defenders",
      "barrack.roomy.hirelings",
      "garden.roomy.hirelings",
    ]);
  });

  it("ignores fields whose names aren't slot fields", () => {
    const read = readSlotFields([
      { name: "", value: "1" },
      { name: "pub.vast", value: "1" },
      { name: "pub.huge.hirelings", value: "1" },
      { name: "pub.vast.guests", value: "1" },
      { name: "__proto__.vast.hirelings", value: "1" },
      { name: "a.pub.vast.hirelings", value: "x" },
    ]);

    expect(read).toEqual({ cells: [], invalid: [] });
  });
});
