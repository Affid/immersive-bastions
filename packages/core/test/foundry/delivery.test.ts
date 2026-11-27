import { describe, expect, it } from "vitest";
import {
  ensureBastionActor,
  ensureGeneralContainer,
  findBastionActor,
  hasFacilities,
} from "../../src/foundry/bastion-actor.ts";
import { deliver } from "../../src/foundry/delivery.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  FakeActor,
  FakeItem,
  fakeWorld,
  requireStorage,
  storageOf,
} from "../fakes.ts";

function swordIn(world: ReturnType<typeof fakeWorld>): string {
  const sword = new FakeItem({
    name: "Longsword",
    type: "weapon",
    system: { quantity: 1 },
  });
  world.documents.set("Compendium.x.Item.sword", sword);
  return "Compendium.x.Item.sword";
}

describe("the bastion actor", () => {
  it("is created once, owned like the character, and remembered", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    // Act
    const first = await ensureBastionActor(character, world.port);
    const second = await ensureBastionActor(character, world.port);

    // Assert
    expect(second).toBe(first);
    expect(first.type).toBe("group");
    expect(first.ownership).toEqual(character.ownership);
    expect(
      storageOf(world, character)?.getFlag("immersive-bastions", "ownerUuid"),
    ).toBe(character.uuid);
    expect(findBastionActor(character, world.port)).toBe(first);
  });

  it("isn't found through a pointer to someone else's bastion", async () => {
    // Arrange: a duplicated character still points at the original's
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = await ensureBastionActor(character, world.port);
    const copy = new FakeActor({ name: "Copy" });
    await copy.setFlag("immersive-bastions", "bastionActor", bastion.id);

    // Act and assert
    expect(findBastionActor(copy, world.port)).toBeUndefined();
  });

  it("has a general storage container", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = await ensureBastionActor(character, world.port);

    const general = await ensureGeneralContainer(bastion, world.port);

    expect(general.type).toBe("container");
    expect(await ensureGeneralContainer(bastion, world.port)).toBe(general);
  });

  it("is needed only by characters with facilities", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    expect(hasFacilities(character)).toBe(true);
    expect(hasFacilities(new FakeActor({}))).toBe(false);
  });
});

describe("deliver", () => {
  it("puts items in the room's container in the bastion actor", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const uuid = swordIn(world);

    // Act
    await deliver(
      { target: "bastion", items: [{ uuid, quantity: 2 }], gold: 0 },
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const bastion = requireStorage(world, character);
    const container = bastion.items.find((i) => i.type === "container");
    const sword = bastion.items.find((i) => i.name === "Longsword");
    expect(container?.name).toBe("Smithy");
    expect(sword?.system).toMatchObject({
      quantity: 2,
      container: container?.id,
    });
  });

  it("stacks a second delivery of the same item", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const uuid = swordIn(world);
    const delivery = {
      target: "bastion" as const,
      items: [{ uuid, quantity: 2 }],
      gold: 0,
    };

    // Act
    await deliver(
      delivery,
      character,
      facility as unknown as FacilityItem,
      world.port,
    );
    await deliver(
      delivery,
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const bastion = requireStorage(world, character);
    const swords = bastion.items.filter((i) => i.name === "Longsword");
    expect(swords).toHaveLength(1);
    expect(swords[0]?.system.quantity).toBe(4);
  });

  it("adds gold to the bastion's purse", async () => {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);

    await deliver(
      { target: "bastion", items: [], gold: 120 },
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    const bastion = requireStorage(world, character);
    expect(bastion.system.currency).toMatchObject({ gp: 120 });
  });

  it("delivers to the owner's own inventory when that's the setting", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const uuid = swordIn(world);

    // Act
    await deliver(
      { target: "owner", items: [{ uuid, quantity: 1 }], gold: 5 },
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const sword = character.items.find((i) => i.name === "Longsword");
    expect(sword?.system).toMatchObject({ quantity: 1 });
    expect(sword?.system.container).toBeUndefined();
    expect(character.system.currency).toMatchObject({ gp: 5 });
    expect(findBastionActor(character, world.port)).toBeUndefined();
  });

  it("reports an item that no longer exists and goes on", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);

    // Act
    await deliver(
      {
        target: "bastion",
        items: [{ uuid: "Item.gone", quantity: 1 }],
        gold: 3,
      },
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(world.notices).toEqual([
      expect.objectContaining({ level: "error" }),
    ]);
    const bastion = requireStorage(world, character);
    expect(bastion.system.currency).toMatchObject({ gp: 3 });
  });
});
