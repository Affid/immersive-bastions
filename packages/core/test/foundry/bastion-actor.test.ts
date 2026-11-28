import { describe, expect, it } from "vitest";
import {
  ensureBastionActor,
  findBastionActor,
  findLegacyBastion,
} from "../../src/foundry/bastion-actor.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  removeActor,
  requireStorage,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

/** A group actor that names the character as its owner. */
function groupFor(
  world: FakeWorld,
  character: FakeActor,
  ownership: Record<string, number> = { default: 0, player1: 2 },
  type = "group",
): FakeActor {
  const actor = new FakeActor({
    name: "Bastion",
    type,
    ownership,
    flags: { [M]: { ownerUuid: character.uuid } },
  });
  world.actors.push(actor);
  return actor;
}

async function pointAt(character: FakeActor, actor: FakeActor): Promise<void> {
  await character.setFlag(M, "bastionActor", actor.id);
}

describe("findBastionActor", () => {
  it("follows the character's pointer to a trusted bastion", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = groupFor(world, character);
    await pointAt(character, bastion);

    expect(findBastionActor(character, world.port)).toBe(bastion);
  });

  it("finds the bastion among the group actors when the pointer is changed", async () => {
    // Arrange: the player points their character at an actor they own
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = groupFor(world, character);
    const decoy = groupFor(world, character, { default: 0, player1: 3 });
    await pointAt(character, decoy);

    // Act and assert
    expect(findBastionActor(character, world.port)).toBe(bastion);
  });

  it("finds the bastion when the pointer is missing", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = groupFor(world, character);

    expect(findBastionActor(character, world.port)).toBe(bastion);
  });

  it("trusts no actor a player owns, nor one everyone owns", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    await pointAt(
      character,
      groupFor(world, character, { default: 0, player1: 3 }),
    );
    groupFor(world, character, { default: 3 });

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });

  it("trusts only group actors", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    await pointAt(character, groupFor(world, character, {}, "npc"));

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });

  it("trusts a bastion a GM owns, as Foundry makes its creator owner", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = groupFor(world, character, { default: 0, gm1: 3 });

    expect(findBastionActor(character, world.port)).toBe(bastion);
  });

  it("finds nothing for another character's bastion", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const other = characterWithFacility(world).character;
    await pointAt(character, groupFor(world, other));

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });
});

describe("ensureBastionActor", () => {
  it("puts the pointer back when it found the bastion by searching", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = groupFor(world, character);
    await character.setFlag(M, "bastionActor", "gone");

    const found = await ensureBastionActor(character, world.port);

    expect(found).toBe(bastion);
    expect(character.getFlag(M, "bastionActor")).toBe(bastion.id);
    expect(world.actors.filter((a) => a.type === "group")).toHaveLength(1);
  });

  it("makes a new bastion when only an untrusted one exists", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const decoy = groupFor(world, character, { default: 0, player1: 3 });
    await pointAt(character, decoy);

    const made = await ensureBastionActor(character, world.port);

    expect(made).not.toBe(decoy);
    expect(made.ownership).toEqual({ default: 0, player1: 2 });
    expect(character.getFlag(M, "bastionActor")).toBe(made.id);
  });

  it("never replaces a schema 1 bastion that waits for its migration", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const old = groupFor(world, character, { default: 0, player1: 3 });
    await old.setFlag(M, "schemaVersion", 1);
    await pointAt(character, old);

    await expect(ensureBastionActor(character, world.port)).rejects.toThrow(
      "migration",
    );
    expect(world.actors.filter((a) => a.type === "group")).toHaveLength(1);
  });

  it("makes a new bastion when the old one is gone", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    await ensureBastionActor(character, world.port);
    const old = requireStorage(world, character);
    removeActor(world, old);

    const made = await ensureBastionActor(character, world.port);

    expect(made).not.toBe(old);
  });
});

describe("findLegacyBastion", () => {
  it("follows the pointer to a schema 1 bastion a player owns", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const old = groupFor(world, character, { default: 0, player1: 3 });
    await pointAt(character, old);

    expect(findLegacyBastion(character, world.port)).toBe(old);
  });

  it("searches only when the pointer is missing", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const old = groupFor(world, character, { default: 0, player1: 3 });

    expect(findLegacyBastion(character, world.port)).toBe(old);
    await character.setFlag(M, "bastionActor", "gone");
    expect(findLegacyBastion(character, world.port)).toBeUndefined();
  });

  it("needs a group actor that names the character", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const other = characterWithFacility(world).character;
    await pointAt(character, groupFor(world, character, {}, "npc"));
    expect(findLegacyBastion(character, world.port)).toBeUndefined();
    await pointAt(character, groupFor(world, other));
    expect(findLegacyBastion(character, world.port)).toBeUndefined();
  });
});
