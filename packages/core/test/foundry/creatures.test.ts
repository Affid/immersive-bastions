import { describe, expect, it } from "vitest";
import {
  housedSizes,
  recruitCreature,
  widenMenagerie,
} from "../../src/foundry/creatures.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  chooseRecruit,
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

function source(
  world: FakeWorld,
  uuid: string,
  name: string,
  size: string,
  cr: number,
): FakeActor {
  const actor = new FakeActor({
    name,
    type: "npc",
    system: { traits: { size }, details: { cr } },
  });
  world.documents.set(uuid, actor);
  return actor;
}

function menagerie(defenders: string[] = []) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "menagerie", {
    defenders: { value: defenders, max: 16 },
  });
  source(world, BEAR, "Brown Bear", "lg", 1);
  return { world, character, facility };
}

const asFacility = (item: FakeItem): FacilityItem =>
  item as unknown as FacilityItem;

const defendersOf = (item: FakeItem): unknown =>
  (item.system.defenders as { value: unknown }).value;

function choose(
  world: FakeWorld,
  facility: FakeItem,
  choice: object,
): Promise<void> {
  return chooseRecruit(world, facility, choice);
}

const bearChoice = {
  kind: "creature",
  sourceUuid: BEAR,
  name: "Brown Bear",
  size: "lg",
  cr: 1,
};

describe("recruitCreature", () => {
  it("brings the chosen creature into the Menagerie, owned like the character", async () => {
    // Arrange
    const { world, character, facility } = menagerie();
    await choose(world, facility, bearChoice);

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("joined");
    const bear = world.actors.find((a) => a.getFlag(M, "role") === "creature");
    expect(bear).toMatchObject({
      name: "Brown Bear",
      type: "npc",
      ownership: character.ownership,
    });
    expect(bear?.getFlag(M, "ownerUuid")).toBe(character.uuid);
    expect(defendersOf(facility)).toEqual([bear?.uuid]);
    expect(facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("leaves a creature that no longer fits without a room, and tells the GM", async () => {
    // Arrange: four Large creatures already
    const { world, character, facility } = menagerie();
    const housed = ["a", "b", "c", "d"].map((id) => {
      const uuid = `Actor.big${id}`;
      source(world, uuid, "Lion", "lg", 1);
      return uuid;
    });
    (facility.system.defenders as { value: string[] }).value = housed;
    await choose(world, facility, bearChoice);

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("unplaced");
    expect(defendersOf(facility)).toEqual(housed);
    expect(world.actors.some((a) => a.getFlag(M, "role") === "creature")).toBe(
      true,
    );
    expect(world.notices.at(-1)?.level).toBe("warn");
  });

  it("copies no creature from a compendium the character's players can't see", async () => {
    // Arrange: the choice points into a GM-only compendium
    const { world, character, facility } = menagerie();
    world.hidden.add(BEAR);
    await choose(world, facility, bearChoice);

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("none");
    expect(world.actors.some((a) => a.getFlag(M, "role") === "creature")).toBe(
      false,
    );
  });

  it("recruits nothing for a missing, forged or too strong choice", async () => {
    // Arrange
    const { world, character, facility } = menagerie();
    const owlbearKing = "Compendium.x.y.Actor.king";
    source(world, owlbearKing, "Owlbear King", "lg", 9);
    const choices = [
      undefined,
      {
        kind: "creature",
        sourceUuid: "javascript:alert(1)",
        name: "x",
        size: "lg",
        cr: 1,
      },
      { ...bearChoice, sourceUuid: "Compendium.x.y.Actor.gone" },
      // The flag says CR 1; the source's own rating counts.
      { ...bearChoice, sourceUuid: owlbearKing },
      { kind: "lieutenant" },
    ];

    // Act
    const outcomes = [];
    for (const choice of choices) {
      if (choice) await choose(world, facility, choice);
      outcomes.push(
        await recruitCreature(character, asFacility(facility), world.port),
      );
    }

    // Assert
    expect(outcomes).toEqual(["none", "none", "none", "none", "none"]);
    expect(defendersOf(facility)).toEqual([]);
    expect(world.actors.some((a) => a.getFlag(M, "role") === "creature")).toBe(
      false,
    );
  });
});

describe("housedSizes", () => {
  it("reads each defender's size; one it can't load counts as unknown", () => {
    const { world, facility } = menagerie();
    source(world, "Actor.wolf", "Wolf", "med", 0.25);
    (facility.system.defenders as { value: string[] }).value = [
      "Actor.wolf",
      "Actor.gone",
    ];

    expect(housedSizes(asFacility(facility), world.port)).toEqual([
      "med",
      undefined,
    ]);
  });
});

describe("widenMenagerie", () => {
  it("gives a Menagerie sixteen defender slots, once", async () => {
    // Arrange: the DMG's Menagerie has four
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "menagerie", {
      defenders: { value: [], max: 4 },
    });

    // Act
    await widenMenagerie(asFacility(facility));
    await widenMenagerie(asFacility(facility));

    // Assert
    expect(facility.system.defenders).toEqual({ value: [], max: 16 });
    expect(facility.updates).toHaveLength(1);
  });

  it("leaves other rooms alone", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "barrack", {
      defenders: { value: [], max: 12 },
    });

    await widenMenagerie(asFacility(facility));

    expect(facility.updates).toHaveLength(0);
  });
});
