import { describe, expect, it } from "vitest";
import { letGo } from "../../src/foundry/staff-release.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const actor = new FakeActor({
    name: "Mira",
    type: "npc",
    ownership: { ...character.ownership },
    flags: { [M]: { ownerUuid: character.uuid, role: "hireling" } },
  });
  world.actors.push(actor);
  return { world, character, bastion, actor };
}

describe("letGo", () => {
  it("deletes a hireling the module hired", async () => {
    const { world, character, actor } = await setup();
    await letGo(actor, character, world.port);
    expect(actor.deleted).toBe(true);
  });

  it("keeps a linked actor, as it was before it was linked", async () => {
    // Arrange: linked by the adoption wizard; only the GM owned it before
    const { world, character, bastion, actor } = await setup();
    await bastion.setFlag(M, `adoptedStaff.${actor.id}`, {
      ownership: { default: 0 },
    });

    // Act
    await letGo(actor, character, world.port);

    // Assert
    expect(actor.deleted).toBe(false);
    expect(actor.ownership).toEqual({ default: 0 });
    expect(actor.getFlag(M, "role")).toBeUndefined();
    expect(actor.getFlag(M, "ownerUuid")).toBeUndefined();
    expect(bastion.getFlag(M, `adoptedStaff.${actor.id}`)).toBeUndefined();
  });

  it("keeps an actor marked linked whose record is gone, without our flags", async () => {
    const { world, character, actor } = await setup();
    await actor.setFlag(M, "adopted", true);
    await letGo(actor, character, world.port);
    expect(actor.deleted).toBe(false);
    expect(actor.getFlag(M, "role")).toBeUndefined();
    expect(actor.ownership).toEqual(character.ownership);
  });

  it("deletes an actor whose own flags claim it was linked", async () => {
    // Arrange: the record lives on the bastion, which players can't write
    const { world, character, actor } = await setup();
    await actor.setFlag(M, "adoptedStaff", { ownership: { default: 3 } });
    await letGo(actor, character, world.port);
    expect(actor.deleted).toBe(true);
  });
});
