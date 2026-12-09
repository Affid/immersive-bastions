import { describe, expect, it, vi } from "vitest";
import {
  raiseAllStorehouses,
  raiseStorehouses,
} from "../../src/foundry/storehouse-limits.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const trade = (stockMax: number | null, profit: number | null) => ({
  stock: { stocked: false, value: 120, max: stockMax },
  profit,
});

/** A character of `level` with a Storehouse holding these numbers. */
function storehouse(
  level: number,
  stockMax: number | null,
  profit: number | null,
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "storehouse", {
    trade: trade(stockMax, profit),
  });
  (character.system as { details: { level: number } }).details.level = level;
  return { world, character, facility };
}

const numbers = (facility: { system: unknown }) => {
  const t = (facility.system as { trade: ReturnType<typeof trade> }).trade;
  return { stockMax: t.stock.max, profit: t.profit, value: t.stock.value };
};

describe("raiseStorehouses", () => {
  it("raises a Storehouse to its owner's level, keeping its goods", async () => {
    // Arrange
    const { character, facility } = storehouse(13, 500, 10);

    // Act
    await raiseStorehouses(character);

    // Assert
    expect(numbers(facility)).toEqual({
      stockMax: 5000,
      profit: 50,
      value: 120,
    });
  });

  it("never lowers a GM's higher number, and writes nothing when all is right", async () => {
    // Arrange
    const high = storehouse(9, 9000, 10);
    const right = storehouse(9, 2000, 20);
    const update = vi.spyOn(right.facility, "update");

    // Act
    await raiseStorehouses(high.character);
    await raiseStorehouses(right.character);

    // Assert
    expect(numbers(high.facility)).toMatchObject({
      stockMax: 9000,
      profit: 20,
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("leaves other facilities and a book room alone", async () => {
    // Arrange: a Workshop, and a book room that borrows the Workshop's subtype
    const world = fakeWorld();
    const { character, facility: workshop } = characterWithFacility(
      world,
      "workshop",
      { trade: trade(500, 10) },
    );
    const forge = character.addItem({
      name: "Artificer's Forge",
      type: "facility",
      system: {
        identifier: "artificers-forge",
        type: { value: "special", subtype: "workshop" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
        trade: trade(500, 10),
      },
    });

    // Act
    await raiseStorehouses(character);

    // Assert
    expect(numbers(workshop)).toMatchObject({ stockMax: 500, profit: 10 });
    expect(numbers(forge)).toMatchObject({ stockMax: 500, profit: 10 });
  });

  it("changes nothing for an owner below level 5", async () => {
    const { character, facility } = storehouse(4, null, null);

    await raiseStorehouses(character);

    expect(numbers(facility)).toMatchObject({ stockMax: null, profit: null });
  });
});

describe("raiseStorehouses, for a Kundarak Vault", () => {
  /** A character of `level` with a Vault as dnd5e's item makes it. */
  function vault(level: number) {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      identifier: "kundarak-vault",
      trade: trade(2000, 20),
    });
    (character.system as { details: { level: number } }).details.level = level;
    return { character, facility };
  }

  it("raises a Vault to its owner's level, keeping its goods", async () => {
    // Arrange
    const at13 = vault(13);
    const at17 = vault(17);

    // Act
    await raiseStorehouses(at13.character);
    await raiseStorehouses(at17.character);

    // Assert
    expect(numbers(at13.facility)).toEqual({
      stockMax: 5000,
      profit: 50,
      value: 120,
    });
    expect(numbers(at17.facility)).toMatchObject({
      stockMax: 5000,
      profit: 100,
    });
  });

  it("writes nothing at level 9, where dnd5e's numbers are right", async () => {
    // Arrange
    const { character, facility } = vault(9);
    const update = vi.spyOn(facility, "update");

    // Act
    await raiseStorehouses(character);

    // Assert
    expect(update).not.toHaveBeenCalled();
  });
});

describe("raiseAllStorehouses", () => {
  it("raises every character's, one failure stopping none of the others", async () => {
    // Arrange
    const broken = storehouse(9, 500, 10);
    vi.spyOn(broken.facility, "update").mockRejectedValue(new Error("no"));
    const fine = storehouse(9, 500, 10);
    const onError = vi.fn();

    // Act
    await raiseAllStorehouses([broken.character, fine.character], onError);

    // Assert
    expect(onError).toHaveBeenCalledTimes(1);
    expect(numbers(fine.facility)).toMatchObject({
      stockMax: 2000,
      profit: 20,
    });
  });
});
