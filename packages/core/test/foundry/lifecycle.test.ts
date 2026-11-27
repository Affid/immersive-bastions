import { describe, expect, it } from "vitest";
import {
  ensureGeneralContainer,
  ensureRoomContainer,
} from "../../src/foundry/bastion-actor.ts";
import {
  onFacilityDeleted,
  syncStaffOwnership,
} from "../../src/foundry/lifecycle.ts";
import { staffFacility } from "../../src/foundry/staff.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    hirelings: { value: [], max: 2 },
  });
  const bastion = await ensureStorage(world, character);
  const room = await ensureRoomContainer(
    bastion,
    facility as unknown as FacilityItem,
  );
  await staffFacility(
    character,
    facility as unknown as FacilityItem,
    world.port,
  );
  for (const actor of world.actors) world.documents.set(actor.uuid, actor);
  return { world, character, facility, bastion, room };
}

describe("onFacilityDeleted", () => {
  it("keeps the room's goods in general storage and removes its container", async () => {
    // Arrange: a sword in the Smithy's container
    const { world, character, facility, bastion, room } = await setup();
    await bastion.createEmbeddedDocuments("Item", [
      { name: "Longsword", type: "weapon", system: { container: room.id } },
    ]);

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const general = await ensureGeneralContainer(bastion, world.port);
    expect(
      bastion.items.find((i) => i.name === "Longsword")?.system,
    ).toMatchObject({ container: general.id });
    expect(bastion.items.find((i) => i.id === room.id)).toBeUndefined();
  });

  it("releases the hirelings the module hired for the room", async () => {
    const { world, character, facility } = await setup();

    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    const hirelings = world.actors.filter(
      (a) => a.getFlag(M, "role") === "hireling",
    );
    expect(hirelings).toHaveLength(2);
    expect(hirelings.every((a) => a.deleted)).toBe(true);
  });

  it("keeps a hireling another room also uses", async () => {
    // Arrange: the second room shares one of the Smithy's hirelings
    const { world, character, facility } = await setup();
    const shared =
      (facility.system.hirelings as { value: string[] }).value[0] ?? "";
    character.addItem({
      name: "Workshop",
      type: "facility",
      system: {
        type: { value: "special", subtype: "workshop" },
        hirelings: { value: [shared], max: 3 },
      },
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(
      world.actors.filter(
        (a) => a.getFlag(M, "role") === "hireling" && !a.deleted,
      ),
    ).toHaveLength(1);
  });
});

describe("syncStaffOwnership", () => {
  it("gives the module's staff the character's ownership", async () => {
    // Arrange
    const { world, character } = await setup();
    character.ownership.player2 = 3;
    delete character.ownership.player1;

    // Act
    await syncStaffOwnership(character, world.port.staffOf(character));

    // Assert
    for (const staff of world.port.staffOf(character))
      expect(staff.ownership).toEqual({ default: 0, player2: 3 });
  });
});
