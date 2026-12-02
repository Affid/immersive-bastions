import { describe, expect, it } from "vitest";
import { FACILITY_KIT } from "../../src/domain/facility-kit.ts";
import {
  facilityItemData,
  facilityKey,
  missingRows,
  presentKeys,
} from "../../src/domain/facility-make.ts";

const row = (subtype: string) => {
  const found = FACILITY_KIT.find((r) => r.subtype === subtype);
  if (!found) throw new Error(`No row for ${subtype}`);
  return found;
};

describe("presentKeys", () => {
  it("reads the facilities a compendium's index holds, by kind and subtype", () => {
    // Arrange
    const index = [
      {
        type: "facility",
        system: { type: { value: "special", subtype: "smithy" } },
      },
      {
        type: "facility",
        system: { type: { value: "basic", subtype: "bedroom" } },
      },
      { type: "weapon", system: { type: { value: "simpleM" } } },
      { type: "facility", system: { type: { value: "special" } } },
      { type: "facility" },
      null,
      "Smithy",
    ];

    // Act
    const keys = presentKeys(index);

    // Assert
    expect([...keys].sort()).toEqual(["basic:bedroom", "special:smithy"]);
  });
});

describe("missingRows", () => {
  it("leaves out the facilities already there", () => {
    // Act
    const rows = missingRows(new Set(["special:smithy", "basic:storage"]));

    // Assert
    expect(rows).toHaveLength(FACILITY_KIT.length - 2);
    expect(rows.map(facilityKey)).not.toContain("special:smithy");
    expect(rows.map(facilityKey)).not.toContain("basic:storage");
    expect(rows.map(facilityKey)).toContain("basic:bedroom");
  });
});

describe("facilityItemData", () => {
  it("makes a special facility from its row, with no rules text", () => {
    // Act
    const data = facilityItemData(row("barrack"), {
      name: "Barrack",
      description: "<p>Quarters for defenders.</p>",
    });

    // Assert
    expect(data).toEqual({
      name: "Barrack",
      type: "facility",
      img: row("barrack").icon,
      system: {
        type: { value: "special", subtype: "barrack" },
        size: "roomy",
        level: 5,
        order: "recruit",
        enlargeable: true,
        hirelings: { max: 1 },
        defenders: { max: 12 },
        description: { value: "<p>Quarters for defenders.</p>" },
      },
      flags: { "immersive-bastions": { madeFacility: true } },
    });
  });

  it("carries a trade facility's stock or creatures and profit", () => {
    // Act
    const store = facilityItemData(row("storehouse"), {
      name: "Storehouse",
      description: "",
    });
    const stable = facilityItemData(row("stable"), {
      name: "Stable",
      description: "",
    });

    // Assert
    expect(store.system).toMatchObject({
      trade: { profit: 10, stock: { max: 500 } },
    });
    expect(stable.system).toMatchObject({
      trade: { profit: 20, creatures: { max: 3 } },
    });
  });

  it("makes a basic facility cramped, with no order and no hirelings", () => {
    // Act
    const data = facilityItemData(row("kitchen"), {
      name: "Kitchen",
      description: "<p>A place to live.</p>",
    });

    // Assert
    expect(data.system).toEqual({
      type: { value: "basic", subtype: "kitchen" },
      size: "cramped",
      level: 5,
      description: { value: "<p>A place to live.</p>" },
    });
  });
});
