import { describe, expect, it, vi } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import {
  recruitCreature,
  widenMenagerie,
} from "../../src/foundry/creatures.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import { roomOrderOf } from "../../src/foundry/order-facts.ts";
import {
  recruitChoices,
  recruitPrice,
} from "../../src/foundry/record-price.ts";
import { recruitDone } from "../../src/foundry/recruits.ts";
import { setDefending } from "../../src/foundry/roster-defend.ts";
import type { RosterDeps } from "../../src/foundry/roster.ts";
import { useRecruit } from "../../src/foundry/run-recruit.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  chooseRecruit,
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

/** The Construct Forge's constructs (Forge of the Artificer), step 8. */

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.actors24.Actor.mmAnimatedFlying";
const GUARDIAN = "Compendium.dnd5e.actors24.Actor.mmShieldGuardian";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

const swordChoice = {
  kind: "creature",
  sourceUuid: SWORD,
  name: "Animated Flying Sword",
  size: "sm",
  cr: 0.25,
} as const;

function source(
  world: FakeWorld,
  uuid: string,
  name: string,
  traits: { size: string; cr: number; type: string },
): void {
  world.documents.set(
    uuid,
    new FakeActor({
      name,
      type: "npc",
      system: {
        traits: { size: traits.size },
        details: { cr: traits.cr, type: { value: traits.type } },
      },
    }),
  );
}

/** A Construct Forge as the book makes it: no defenders' places. */
function forge(defenders: { value: string[]; max: number | null }) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: "construct-forge",
    size: "vast",
    defenders,
  });
  source(world, SWORD, "Animated Flying Sword", {
    size: "sm",
    cr: 0.25,
    type: "construct",
  });
  source(world, GUARDIAN, "Shield Guardian", {
    size: "lg",
    cr: 7,
    type: "construct",
  });
  source(world, BEAR, "Brown Bear", { size: "lg", cr: 1, type: "beast" });
  return { world, character, facility };
}

const asFacility = (item: FakeItem): FacilityItem =>
  item as unknown as FacilityItem;

const defendersOf = (item: FakeItem) =>
  item.system.defenders as { value: string[]; max: number | null };

describe("a finished Construct Forge recruit", () => {
  it("builds the construct as a defender and gives the Forge a place for it", async () => {
    // Arrange
    const { world, character, facility } = forge({ value: [], max: null });
    await chooseRecruit(world, facility, swordChoice);

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("joined");
    const sword = world.actors.find((a) => a.getFlag(M, "role") === "creature");
    expect(sword?.name).toBe("Animated Flying Sword");
    expect(defendersOf(facility)).toEqual({ value: [sword?.uuid], max: 1 });
    expect(facility.updates).toHaveLength(1);
  });

  it("builds a Shield Guardian, too strong and too large for a Menagerie", async () => {
    // Arrange: six constructs already, in six places
    const housed = ["a", "b", "c", "d", "e", "f"].map((id) => `Actor.c${id}`);
    const { world, character, facility } = forge({ value: housed, max: 6 });
    await chooseRecruit(world, facility, {
      ...swordChoice,
      sourceUuid: GUARDIAN,
      name: "Shield Guardian",
      size: "lg",
      cr: 7,
    });

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("joined");
    expect(defendersOf(facility).value).toHaveLength(7);
    expect(defendersOf(facility).max).toBe(7);
  });

  it("never lowers the places, so a lost construct leaves its place empty", async () => {
    // Arrange: three places, one construct left after an attack
    const { world, character, facility } = forge({
      value: ["Actor.left"],
      max: 3,
    });
    await chooseRecruit(world, facility, swordChoice);

    // Act
    await recruitCreature(character, asFacility(facility), world.port);

    // Assert
    expect(defendersOf(facility).value).toHaveLength(2);
    expect(defendersOf(facility).max).toBe(3);
  });

  it("builds nothing chosen around the list, and says why", async () => {
    // Arrange: the flag is the owner's to write
    const { world, character, facility } = forge({ value: [], max: null });
    await chooseRecruit(world, facility, {
      ...swordChoice,
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });

    // Act
    const outcome = await recruitCreature(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("none");
    expect(defendersOf(facility)).toEqual({ value: [], max: null });
    expect(world.notices.at(-1)?.message).toContain(
      `${M}.constructs.badChoice`,
    );
  });

  it("is built when a recruit order finishes", async () => {
    // Arrange
    const { world, facility } = forge({ value: [], max: null });
    await chooseRecruit(world, facility, swordChoice);
    const services = vi.fn(() => Promise.resolve(gmServices));

    // Act
    await recruitDone(asFacility(facility), {
      port: world.port,
      autoStaff: () => true,
      services,
      recipients: () => [],
      turnOf: () => 0,
    });

    // Assert: no GM chunk needed
    expect(defendersOf(facility).value).toHaveLength(1);
    expect(services).not.toHaveBeenCalled();
  });

  it("keeps the Menagerie's sixteen places away from the Forge", async () => {
    // Arrange
    const { facility } = forge({ value: [], max: null });

    // Act
    await widenMenagerie(asFacility(facility));

    // Assert
    expect(facility.updates).toHaveLength(0);
  });
});

describe("the Construct Forge's recruit price", () => {
  async function priced(choice: object) {
    const { world, facility } = forge({ value: [], max: null });
    await facility.setFlag(M, "recruit", choice);
    await facility.update({
      system: { progress: { value: 0, max: 7, order: "recruit", paid: false } },
    });
    const room = asFacility(facility);
    return recruitPrice(room, roomOrderOf(room), world.port);
  }

  it("is the list's gold and days, with the construct as its source says", async () => {
    // Act
    const price = await priced({
      ...swordChoice,
      sourceUuid: GUARDIAN,
      name: "Big Friend",
      size: "tiny",
      cr: 0,
    });

    // Assert
    expect(price).toEqual({
      choice: {
        kind: "creature",
        sourceUuid: GUARDIAN,
        name: "Shield Guardian",
        size: "lg",
        cr: 7,
      },
      gp: 25000,
      days: 63,
    });
    expect(price && recruitChoices(price)).toEqual({
      recruitGp: 25000,
      recruitDays: 63,
    });
  });

  it("refuses a creature off the list", async () => {
    // Act
    const price = await priced({ ...swordChoice, sourceUuid: BEAR });

    // Assert
    expect(price).toBeUndefined();
  });
});

describe("recruitChoices", () => {
  it("passes on only what the recruit has", () => {
    expect(recruitChoices({ choice: null })).toEqual({});
    expect(recruitChoices({ choice: null, gp: 500 })).toEqual({
      recruitGp: 500,
    });
  });
});

describe("a run's queued construct", () => {
  it("is issued when it is on the list", async () => {
    // Arrange
    const { world, facility } = forge({ value: [], max: null });
    const use = vi.fn(() => Promise.resolve({}));

    // Act
    const used = await useRecruit(
      asFacility(facility),
      swordChoice,
      use,
      world.port,
    );

    // Assert
    expect(used).toEqual({});
    expect(facility.getFlag(M, "recruit")).toEqual(swordChoice);
  });

  it("is refused, saying why, when it is off the list", async () => {
    // Arrange
    const { world, facility } = forge({ value: [], max: null });
    const use = vi.fn(() => Promise.resolve({}));

    // Act
    const used = await useRecruit(
      asFacility(facility),
      { ...swordChoice, sourceUuid: BEAR },
      use,
      world.port,
    );

    // Assert
    expect(used).toBeUndefined();
    expect(use).not.toHaveBeenCalled();
    expect(world.notices.at(-1)?.message).toBe(
      `${M}.constructs.refusal.listed`,
    );
  });
});

describe("a construct off defence", () => {
  it("can be kept out of attacks by its owner, as a Menagerie creature", async () => {
    // Arrange
    const { world, character, facility } = forge({ value: [], max: 1 });
    const sword = new FakeActor({
      name: "Animated Flying Sword",
      type: "npc",
      flags: { [M]: { ownerUuid: character.uuid, role: "creature" } },
    });
    world.actors.push(sword);
    world.documents.set(sword.uuid, sword);
    defendersOf(facility).value = [sword.uuid];
    const deps: RosterDeps = {
      port: world.port,
      isGM: () => false,
      canManage: () => true,
      presence: () => PRESENT,
      gmOnline: () => true,
      userOwns: () => true,
    };
    const slot = { roomId: facility.id, index: 0, uuid: sword.uuid };

    // Act
    const outcome = await setDefending(character, slot, false, deps);

    // Assert
    expect(outcome).toBe("set");
    expect(sword.getFlag(M, "defends")).toBe(false);
  });
});
