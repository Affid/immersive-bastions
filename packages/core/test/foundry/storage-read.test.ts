import { describe, expect, it } from "vitest";
import {
  ensureGeneralContainer,
  ensureRoomContainer,
} from "../../src/foundry/bastion-actor.ts";
import { readStorage } from "../../src/foundry/storage-read.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeItem,
} from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const room = (facility: FakeItem) => facility as unknown as FacilityItem;

function facility(character: FakeActor, name: string, system: object = {}) {
  return character.addItem({
    name,
    type: "facility",
    system: {
      type: { value: "basic", subtype: "bedroom" },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
      ...system,
    },
  });
}

async function setup() {
  const world = fakeWorld();
  const { character, facility: smithy } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const store = await ensureRoomContainer(bastion, room(smithy));
  return { world, character, smithy, bastion, store };
}

describe("readStorage", () => {
  it("lists a room's stored items, by name, with their pictures and quantities", async () => {
    // Arrange
    const { character, bastion, store } = await setup();
    const shield = bastion.addItem({
      name: "Shield",
      type: "equipment",
      system: { container: store.id, quantity: 2 },
    });
    Object.assign(shield, { img: "icons/shield.webp" });
    const sword = bastion.addItem({
      name: "Longsword",
      type: "weapon",
      system: { container: store.id },
    });

    // Act
    const model = readStorage(character, bastion, l);

    // Assert
    expect(model.empty).toEqual([]);
    expect(model.sections).toEqual([
      {
        containerId: store.id,
        name: "Smithy",
        rows: [
          {
            id: sword.id,
            uuid: sword.uuid,
            name: "Longsword",
            img: "",
            quantity: 1,
            container: false,
          },
          expect.objectContaining({
            name: "Shield",
            img: "icons/shield.webp",
            quantity: 2,
          }),
        ],
      },
    ]);
  });

  it("names the rooms with nothing stored on one line, whether or not they have a container", async () => {
    // Arrange
    const { character, bastion } = await setup();
    const bedroom = facility(character, "Bedroom");
    await ensureRoomContainer(bastion, room(bedroom));
    facility(character, "Pub");

    // Act
    const model = readStorage(character, bastion, l);

    // Assert
    expect(model.sections).toEqual([]);
    expect(model.empty).toEqual(["Smithy", "Bedroom", "Pub"]);
  });

  it("shows a Storehouse's goods in its section, even with no items", async () => {
    // Arrange
    const { character, bastion } = await setup();
    facility(character, "Storehouse", {
      trade: { stock: { value: 450, max: 2000 }, profit: 20 },
    });

    // Act
    const model = readStorage(character, bastion, l);

    // Assert
    expect(model.sections).toEqual([
      {
        containerId: null,
        name: "Storehouse",
        rows: [],
        goods: expect.stringContaining("goodsProfit") as string,
      },
    ]);
    expect(model.sections[0]?.goods).toContain("storage.goods");
    expect(model.empty).toEqual(["Smithy"]);
  });

  it("leaves out goods for a trade without a limit", async () => {
    const { character, bastion } = await setup();
    facility(character, "Armory", { trade: { stock: { stocked: true } } });

    const model = readStorage(character, bastion, l);

    expect(model.sections).toEqual([]);
    expect(model.empty).toEqual(["Smithy", "Armory"]);
  });

  it("shows a container inside a storage as one row, which is opened, not taken", async () => {
    // Arrange
    const { character, bastion, store } = await setup();
    const pack = bastion.addItem({
      name: "Backpack",
      type: "container",
      system: { container: store.id },
    });
    bastion.addItem({
      name: "Rope",
      type: "loot",
      system: { container: pack.id },
    });

    // Act
    const model = readStorage(character, bastion, l);

    // Assert
    expect(model.sections[0]?.rows).toEqual([
      expect.objectContaining({ id: pack.id, container: true }),
    ]);
  });

  it("puts the general storage last, only when something is in it", async () => {
    // Arrange
    const { world, character, bastion, store } = await setup();
    const general = await ensureGeneralContainer(bastion, world.port);
    bastion.addItem({
      name: "Silver chalice",
      system: { container: general.id },
    });
    bastion.addItem({ name: "Tongs", system: { container: store.id } });

    // Act
    const model = readStorage(character, bastion, l);

    // Assert
    expect(model.sections.map((s) => s.name)).toEqual([
      "Smithy",
      "immersive-bastions.bastion.generalStorage",
    ]);
    expect(model.sections[1]).toMatchObject({
      containerId: general.id,
      general: true,
    });
  });

  it("leaves out an empty general storage", async () => {
    const { world, character, bastion } = await setup();
    await ensureGeneralContainer(bastion, world.port);

    expect(readStorage(character, bastion, l).sections).toEqual([]);
  });
});
