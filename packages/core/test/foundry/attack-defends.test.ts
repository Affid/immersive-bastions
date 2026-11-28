import { describe, expect, it } from "vitest";
import { applyAttack } from "../../src/foundry/attack.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const DEATHS = "immersive-bastions.events.attack.deaths";

function actor(world: FakeWorld, name: string, flags: object): FakeActor {
  const made = new FakeActor({ name, type: "npc", flags: { [M]: flags } });
  world.actors.push(made);
  world.documents.set(made.uuid, made);
  return made;
}

const creature = (
  world: FakeWorld,
  name: string,
  ownerUuid: string,
  defends?: boolean,
): FakeActor =>
  actor(world, name, {
    ownerUuid,
    role: "creature",
    ...(defends === undefined ? {} : { defends }),
  });

/**
 * A character with a Menagerie (its first room, so the one an attack
 * shuts down) holding what `fill` returns, and its bastion.
 */
async function setup(
  fill: (world: FakeWorld, character: FakeActor) => readonly string[],
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "menagerie");
  facility.system.defenders = { value: [...fill(world, character)], max: 16 };
  const bastion = await ensureStorage(world, character);
  return { world, character, menagerie: facility, bastion };
}

const slots = (item: { system: Record<string, unknown> }): unknown =>
  (item.system.defenders as { value: unknown }).value;

describe("applyAttack and creatures that don't defend", () => {
  it("neither counts a creature that doesn't defend nor picks it as a victim", async () => {
    // Arrange: the wolf comes first, where the random pick lands
    const s = await setup((world, character) => [
      creature(world, "Wolf", character.uuid, false).uuid,
      creature(world, "Bear", character.uuid).uuid,
    ]);
    const [wolf, bear] = s.world.actors.filter((a) => a.type === "npc");
    s.world.rolls.push([1, 1, 6, 6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert: two 1s, but only the bear defends
    expect(lines).toContain(`${DEATHS} {"count":"1"}`);
    expect(slots(s.menagerie)).toEqual([wolf?.uuid]);
    expect(bear?.getFlag(M, "status")).toBe("dead");
    expect(wolf?.getFlag(M, "status")).toBeUndefined();
  });

  it("shuts a facility when only creatures that don't defend are left", async () => {
    // Arrange: no 1s at all
    const s = await setup((world, character) => [
      creature(world, "Wolf", character.uuid, false).uuid,
    ]);
    s.world.rolls.push([6, 6, 6, 6, 6, 6]);

    // Act
    await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(s.menagerie.system.disabled).toBe(true);
    expect(slots(s.menagerie)).toHaveLength(1);
  });

  it("shuts nothing while a creature still defends", async () => {
    const s = await setup((world, character) => [
      creature(world, "Wolf", character.uuid, true).uuid,
    ]);
    s.world.rolls.push([6, 6, 6, 6, 6, 6]);

    await applyAttack(s.character, s.bastion, s.world.port);

    expect(s.menagerie.system.disabled).toBe(false);
  });

  it("ignores the flag on the shared defender, in another room, or on another character's creature", async () => {
    // Arrange: each of these carries a forged `defends: false`
    const s = await setup((world, character) => [
      creature(world, "Stray", "Actor.someoneElse", false).uuid,
      actor(world, "Hound", { ownerUuid: character.uuid, defends: false }).uuid,
    ]);
    const shared = actor(s.world, "Defender", {
      ownerUuid: s.character.uuid,
      role: "defender",
      defends: false,
    });
    const boar = creature(s.world, "Boar", s.character.uuid, false);
    const indexEntry = "Compendium.x.y.Actor.z";
    s.world.documents.set(indexEntry, { name: "Not a loaded document" });
    s.character.addItem({
      name: "Barrack",
      type: "facility",
      system: {
        type: { value: "special", subtype: "barrack" },
        defenders: {
          value: [shared.uuid, shared.uuid, boar.uuid, indexEntry],
          max: 12,
        },
        disabled: false,
      },
    });
    s.world.rolls.push([1, 1, 1, 1, 1, 1]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert: all six defend, and all six fall
    expect(lines).toContain(`${DEATHS} {"count":"6"}`);
    expect(slots(s.menagerie)).toEqual([]);
  });
});
