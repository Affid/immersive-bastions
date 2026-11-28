import { describe, expect, it } from "vitest";
import {
  ensureBastionActor,
  ensureGeneralContainer,
  findBastionActor,
  hasFacilities,
  syncOwnership,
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
    // Owners see the bastion; only the GM's client changes it.
    expect(first.ownership).toEqual({ default: 0, player1: 2 });
    expect(
      storageOf(world, character)?.getFlag("immersive-bastions", "ownerUuid"),
    ).toBe(character.uuid);
    expect(findBastionActor(character, world.port)).toBe(first);
  });

  it("is created once when two deliveries ask at the same time", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const [a, b] = await Promise.all([
      ensureBastionActor(character, world.port),
      ensureBastionActor(character, world.port),
    ]);

    expect(a).toBe(b);
    expect(world.actors.filter((x) => x.type === "group")).toHaveLength(1);
  });

  it("follows the character's ownership", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    await ensureBastionActor(character, world.port);
    character.ownership.player2 = 3;
    delete character.ownership.player1;

    // Act
    await syncOwnership(character, world.port);

    // Assert
    const storage = requireStorage(world, character);
    expect(storage.ownership).toEqual({ default: 0, player2: 2 });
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

  it("skips items delivered before an interruption and reports progress", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    const uuid = swordIn(world);
    const done: number[] = [];

    // Act
    await deliver(
      {
        target: "bastion",
        items: [
          { uuid, quantity: 1 },
          { uuid, quantity: 5 },
        ],
        gold: 0,
      },
      character,
      facility as unknown as FacilityItem,
      world.port,
      { from: 1, onItem: (n) => Promise.resolve(void done.push(n)) },
    );

    // Assert
    const bastion = requireStorage(world, character);
    expect(
      bastion.items.find((i) => i.name === "Longsword")?.system,
    ).toMatchObject({ quantity: 5 });
    expect(done).toEqual([2]);
  });

  it("refuses to deliver a document that isn't an item", async () => {
    // Arrange: a uuid that points at an actor
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world);
    world.documents.set("Actor.x", new FakeActor({ name: "Not an item" }));

    // Act
    await deliver(
      { target: "bastion", items: [{ uuid: "Actor.x", quantity: 1 }], gold: 0 },
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const bastion = requireStorage(world, character);
    expect(bastion.items.find((i) => i.name === "Not an item")).toBeUndefined();
    expect(world.notices[0]?.level).toBe("error");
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
