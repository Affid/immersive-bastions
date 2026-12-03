import { describe, expect, it } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { widenMenagerie } from "../../src/foundry/creatures.ts";
import { restDialogView } from "../../src/foundry/rest-dialog.ts";
import { roomMakes } from "../../src/foundry/room-makes.ts";
import { modeCard } from "../../src/foundry/room-modes.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

/**
 * The three book rooms that borrow a DMG room's subtype (docs/PLAN.md
 * 8.13) get none of that room's rules.
 */

const asFacility = (item: unknown): FacilityItem => item as FacilityItem;

const BUILT = { building: { built: true }, size: "roomy" };

/** dnd5e's Book, which an Arcane Study makes, findable by its id. */
function withBook(world: ReturnType<typeof fakeWorld>): void {
  world.documents.set("Compendium.dnd5e.equipment24.Item.phbagBook0000000", {
    name: "Book",
  });
}

describe("a book room that borrows a DMG room's subtype", () => {
  it("offers no rest at the bastion for an Artificer's Forge or a Cult of the Dragon Archive", async () => {
    // Arrange: a Workshop and an Arcane Study by subtype, the books' by identifier
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "workshop", {
      ...BUILT,
      identifier: "artificers-forge",
    });
    character.addItem({
      name: "Cult of the Dragon Archive",
      type: "facility",
      system: {
        ...BUILT,
        identifier: "cult-of-the-dragon-archive",
        type: { value: "special", subtype: "arcaneStudy" },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
    await ensureStorage(world, character);

    // Act
    const long = restDialogView(character, "long", world.port);
    const short = restDialogView(character, "short", world.port);

    // Assert
    expect(long).toBeUndefined();
    expect(short).toBeUndefined();
  });

  it("shows no Arcane Study crafts on a Cult of the Dragon Archive", () => {
    // Arrange
    const world = fakeWorld();
    withBook(world);
    const { facility } = characterWithFacility(world, "arcaneStudy", {
      ...BUILT,
      identifier: "cult-of-the-dragon-archive",
    });

    // Act
    const makes = roomMakes(asFacility(facility), world.port);

    // Assert
    expect(makes).toBeUndefined();
  });

  it("gives an Artificer's Forge no Workshop tools to choose", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "workshop", {
      ...BUILT,
      identifier: "artificers-forge",
    });
    const bastion = await ensureStorage(world, character);

    // Act
    const card = modeCard(asFacility(facility), character, bastion, {
      port: world.port,
      isGM: () => true,
      canManage: () => true,
      gm: memoryGmState(),
      confirm: () => Promise.resolve(true),
      onError: (error) => {
        throw error;
      },
    });

    // Assert
    expect(card).toBeUndefined();
  });

  it("leaves an Emerald Enclave Grove's defender slots as the item has them", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "menagerie", {
      ...BUILT,
      identifier: "emerald-enclave-grove",
      defenders: { value: [], max: null },
    });

    // Act
    await widenMenagerie(asFacility(facility));

    // Assert
    expect(facility.updates).toEqual([]);
  });

  it("still treats a DMG room renamed by its owner as that room", () => {
    // Arrange: an Arcane Study whose owner changed its identifier
    const world = fakeWorld();
    withBook(world);
    const { facility } = characterWithFacility(world, "arcaneStudy", {
      ...BUILT,
      identifier: "the-wizards-den",
    });

    // Act
    const makes = roomMakes(asFacility(facility), world.port);

    // Assert
    expect(makes?.own).toEqual(["Book"]);
  });
});
