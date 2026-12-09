import { describe, expect, it } from "vitest";
import { oneMoreCharge } from "../../src/domain/forge-charge.ts";
import { ARTIFICERS_FORGE } from "../../src/domain/khorvaire-rooms.ts";
import { hasRestBenefit } from "../../src/domain/rest-rooms.ts";

const nested = (id: string, spent: number) => ({
  _id: id,
  system: { uses: { spent } },
});

describe("oneMoreCharge, the Artificer's Forge", () => {
  it("gives a magic item the rest recharged one more charge", () => {
    // Arrange: the wand had 5 spent, the rest brought it to 3
    const updates = [nested("wand1", 3)];

    // Act
    const result = oneMoreCharge(updates, new Map([["wand1", 5]]));

    // Assert
    expect(result.updates).toEqual([nested("wand1", 2)]);
    expect(result.ids).toEqual(["wand1"]);
  });

  it("keeps the rest of the update, its activities' uses included", () => {
    // Arrange
    const staff = {
      _id: "staff1",
      name: "x",
      system: { uses: { spent: 4, max: 10 }, activities: { a1: {} } },
    };

    // Act
    const result = oneMoreCharge([staff], new Map([["staff1", 6]]));

    // Assert
    expect(result.updates).toEqual([
      {
        _id: "staff1",
        name: "x",
        system: { uses: { spent: 3, max: 10 }, activities: { a1: {} } },
      },
    ]);
    expect(result.ids).toEqual(["staff1"]);
  });

  it("gives nothing past the item's max, nor where the rest gave nothing", () => {
    // Arrange: full again; unchanged; emptied (lose all); not a magic item
    const updates = [
      nested("full1", 0),
      nested("same1", 2),
      nested("lost1", 7),
      nested("rope1", 1),
    ];
    const before = new Map([
      ["full1", 4],
      ["same1", 2],
      ["lost1", 3],
    ]);

    // Act
    const result = oneMoreCharge(updates, before);

    // Assert
    expect(result.updates).toEqual(updates);
    expect(result.ids).toEqual([]);
  });

  it("keeps other updates and odd entries as they are, and changes no input", () => {
    // Arrange
    const hitDice = { _id: "class1", "system.hd.spent": 1 };
    const dotted = { _id: "flat1", "system.uses.spent": 1 };
    const wand = nested("wand1", 3);
    const odd = [nested("bad1", -1), nested("nan1", Number.NaN)];
    const updates = [null, "x", { _id: 5 }, hitDice, dotted, wand, ...odd];
    const frozen = structuredClone(updates);
    const before = new Map([
      ["wand1", 5],
      ["bad1", 2],
      ["nan1", 3],
      ["flat1", 3],
    ]);

    // Act
    const result = oneMoreCharge(updates, before);

    // Assert
    expect(result.updates).toEqual([
      null,
      "x",
      { _id: 5 },
      hitDice,
      dotted,
      nested("wand1", 2),
      ...odd,
    ]);
    expect(result.updates[3]).toBe(hitDice);
    expect(result.ids).toEqual(["wand1"]);
    expect(updates).toEqual(frozen);
  });

  it("makes the Forge a room with a rest benefit", () => {
    expect(hasRestBenefit([ARTIFICERS_FORGE])).toBe(true);
  });
});
