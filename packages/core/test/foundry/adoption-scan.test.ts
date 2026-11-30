import { describe, expect, it } from "vitest";
import { scanAdoption } from "../../src/foundry/adoption-scan.ts";
import { setHold } from "../../src/foundry/room-store.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

function card(
  characterId: string,
  facilityId: string,
  costs: object,
  at: number,
) {
  return Object.assign(
    new FakeItem({
      name: "card",
      type: "bastionOrder",
      system: { item: { id: facilityId }, order: "craft", costs },
    }),
    {
      speaker: { actor: characterId },
      author: { id: "player1", isGM: false },
      timestamp: at,
    },
  );
}

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 3, max: 7, order: "craft", paid: true },
    craft: { item: "Item.sword", quantity: 1 },
    hirelings: { value: [], max: 2 },
  });
  world.documents.set("Item.sword", { name: "Longsword", system: {} });
  const bastion = await ensureStorage(world, character);
  return { world, character, facility, bastion };
}

describe("scanAdoption", () => {
  it("lists nobody when nothing waits", async () => {
    const { world } = await setup();
    expect(
      scanAdoption({
        port: world.port,
        messages: () => [],
        canUserManage: () => true,
      }),
    ).toEqual([]);
  });

  it("lists a held room with dnd5e's card and the default it gives", async () => {
    // Arrange: dnd5e's card says paid
    const { world, character, facility, bastion } = await setup();
    await setHold(bastion, facility.id, {
      reason: "unrecorded",
      costGp: 7,
      at: 1,
    });
    const cards = [
      card(character.id, facility.id, { gold: 1, paid: false }, 1),
      card(character.id, facility.id, { gold: 8, paid: true }, 2),
    ];
    const messages = () => cards as unknown as ChatMessageDocument[];

    // Act
    const [rows] = scanAdoption({
      port: world.port,
      messages,
      canUserManage: () => true,
    });

    // Assert
    expect(rows?.orders).toEqual([
      {
        facilityId: facility.id,
        room: "Smithy",
        order: "craft",
        item: "Longsword",
        daysLeft: 4,
        rulesGp: 7,
        reason: "unrecorded",
        card: { gold: 8, paid: true },
        choice: "paid",
      },
    ]);
    expect(rows?.cards.map((c) => c.gold)).toEqual([1]);
  });

  it("lists staff it can link, with their rooms", async () => {
    const { world, character, facility } = await setup();
    const ann = new FakeActor({ name: "Ann", type: "npc" });
    const pc = new FakeActor({ name: "Pal", type: "character" });
    for (const a of [ann, pc]) {
      world.actors.push(a);
      world.documents.set(a.uuid, a);
    }
    facility.system.hirelings = { value: [ann.uuid, pc.uuid], max: 2 };
    const [rows] = scanAdoption({
      port: world.port,
      messages: () => [],
      canUserManage: () => true,
    });
    expect(rows?.staff).toEqual([
      {
        uuid: ann.uuid,
        role: "hireling",
        name: "Ann",
        rooms: ["Smithy"],
        suggested: false,
      },
    ]);
    expect(rows?.uuid).toBe(character.uuid);
  });

  it("suggests linking only staff that were there when the module met the bastion", async () => {
    const { world, facility, bastion } = await setup();
    const [ann, villain] = ["Ann", "Villain"].map((name) => {
      const a = new FakeActor({ name, type: "npc" });
      world.actors.push(a);
      world.documents.set(a.uuid, a);
      return a;
    }) as [FakeActor, FakeActor];
    facility.system.hirelings = { value: [ann.uuid, villain.uuid], max: 2 };
    await bastion.setFlag("immersive-bastions", "metStaff", [ann.uuid]);
    const [rows] = scanAdoption({
      port: world.port,
      messages: () => [],
      canUserManage: () => true,
    });
    expect(rows?.staff.map((r) => [r.name, r.suggested])).toEqual([
      ["Ann", true],
      ["Villain", false],
    ]);
  });

  it("lists a Garden without a type, guessing it from its harvest", async () => {
    const { world, character } = await setup();
    character.addItem({
      name: "Garden",
      type: "facility",
      system: {
        type: { value: "special", subtype: "garden" },
        size: "vast",
        progress: { value: 0, max: 7, order: "harvest", paid: false },
        craft: { item: "Item.rations", quantity: 100 },
      },
    });
    world.documents.set("Item.rations", { system: { identifier: "rations" } });
    const [rows] = scanAdoption({
      port: world.port,
      messages: () => [],
      canUserManage: () => true,
    });
    expect(rows?.gardens).toMatchObject([
      { room: "Garden", slots: 2, guess: "food" },
    ]);
  });

  it("leaves a Garden's held harvest to its type", async () => {
    const { world, character, bastion } = await setup();
    const garden = character.addItem({
      name: "Garden",
      type: "facility",
      system: {
        type: { value: "special", subtype: "garden" },
        progress: { value: 0, max: 7, order: "harvest", paid: false },
        craft: { item: null, quantity: 1 },
      },
    });
    await setHold(bastion, garden.id, { reason: "caps", costGp: 0, at: 1 });
    const [rows] = scanAdoption({
      port: world.port,
      messages: () => [],
      canUserManage: () => true,
    });
    expect(rows?.orders[0]?.choice).toBe("later");
  });
});
