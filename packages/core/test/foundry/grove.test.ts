import { describe, expect, it } from "vitest";
import {
  recruitCreature,
  widenMenagerie,
} from "../../src/foundry/creatures.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import { groveDone } from "../../src/foundry/grove-done.ts";
import { roomOrderOf } from "../../src/foundry/order-facts.ts";
import { recruitPrice } from "../../src/foundry/record-price.ts";
import { recruitDone } from "../../src/foundry/recruits.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  chooseRecruit,
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

/** The Emerald Enclave Grove's recruits (Heroes of Faerûn), 8.13. */

const M = "immersive-bastions";
const TREANT = "Compendium.dnd5e.actors24.Actor.treant";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

const treantChoice = {
  kind: "creature",
  sourceUuid: TREANT,
  name: "Treant",
  size: "huge",
  cr: 9,
};

function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "menagerie", {
    identifier: "emerald-enclave-grove",
    size: "vast",
    defenders: { value: [], max: 16 },
  });
  world.documents.set(
    TREANT,
    new FakeActor({
      name: "Treant",
      type: "npc",
      system: {
        traits: { size: "huge" },
        details: { cr: 9, type: { value: "plant" } },
      },
    }),
  );
  world.documents.set(
    BEAR,
    new FakeActor({
      name: "Brown Bear",
      type: "npc",
      system: {
        traits: { size: "lg" },
        details: { cr: 1, type: { value: "beast" } },
      },
    }),
  );
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  return { world, character, facility, deps };
}

const asFacility = (item: FakeItem): FacilityItem =>
  item as unknown as FacilityItem;

const defendersOf = (item: FakeItem): unknown[] =>
  (item.system.defenders as { value: unknown[] }).value;

const lastCard = (world: FakeWorld): string =>
  (world.messages.at(-1) as { content?: string } | undefined)?.content ?? "";

describe("the Grove's finished recruit order", () => {
  it("brings the creature in on an even d2, with a card", async () => {
    // Arrange
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, treantChoice);
    ctx.world.rolls.push([2]);

    // Act
    await groveDone(asFacility(ctx.facility), ctx.deps);

    // Assert
    expect(defendersOf(ctx.facility)).toHaveLength(1);
    expect(lastCard(ctx.world)).toContain(`${M}.grove.came`);
    expect(lastCard(ctx.world)).toContain("&quot;roll&quot;:&quot;2&quot;");
  });

  it("names the creature as its source does, not as the choice says", async () => {
    // Arrange: the flag is the owner's to write
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, {
      ...treantChoice,
      name: "Tarrasque",
    });
    ctx.world.rolls.push([1]);

    // Act
    await groveDone(asFacility(ctx.facility), ctx.deps);

    // Assert
    expect(lastCard(ctx.world)).toContain(
      "&quot;creature&quot;:&quot;Treant&quot;",
    );
  });

  it("rolls nothing for a creature that can't come, and says why", async () => {
    // Arrange: a Beast chosen around the picker
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, {
      ...treantChoice,
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });
    ctx.world.rolls.push([2]);

    // Act
    await groveDone(asFacility(ctx.facility), ctx.deps);

    // Assert: the die is still unrolled, no card, the choice cleared
    expect(ctx.world.rolls).toEqual([[2]]);
    expect(ctx.world.messages).toEqual([]);
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
    expect(ctx.world.notices.at(-1)?.message).toContain(`${M}.grove.badChoice`);
  });

  it("clears the choice when the roll fails", async () => {
    // Arrange
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, treantChoice);
    const failure = new Error("dice failed");
    const port = { ...ctx.world.port, roll: () => Promise.reject(failure) };

    // Act
    const done = groveDone(asFacility(ctx.facility), { ...ctx.deps, port });

    // Assert
    await expect(done).rejects.toBe(failure);
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("brings nothing on an odd d2, says so, and clears the choice", async () => {
    // Arrange
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, treantChoice);
    ctx.world.rolls.push([1]);

    // Act
    await groveDone(asFacility(ctx.facility), ctx.deps);

    // Assert
    expect(defendersOf(ctx.facility)).toEqual([]);
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
    expect(lastCard(ctx.world)).toContain(`${M}.grove.declined`);
    expect(lastCard(ctx.world)).toContain(
      "&quot;creature&quot;:&quot;Treant&quot;",
    );
  });

  it("is rolled in the GM's chunk when a recruit order finishes", async () => {
    // Arrange
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, treantChoice);
    ctx.world.rolls.push([2]);

    // Act
    await recruitDone(asFacility(ctx.facility), {
      ...ctx.deps,
      autoStaff: () => true,
      services: () => Promise.resolve(gmServices),
      turnOf: () => 0,
    });

    // Assert
    expect(defendersOf(ctx.facility)).toHaveLength(1);
  });

  it("refuses a Beast chosen around the picker", async () => {
    // Arrange: the flag is the owner's to write
    const ctx = setup();
    await chooseRecruit(ctx.world, ctx.facility, {
      ...treantChoice,
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });

    // Act
    const outcome = await recruitCreature(
      ctx.character,
      asFacility(ctx.facility),
      ctx.world.port,
    );

    // Assert
    expect(outcome).toBe("none");
    expect(defendersOf(ctx.facility)).toEqual([]);
  });

  it("gives the Grove sixteen defender slots, as the Menagerie's", async () => {
    // Arrange
    const ctx = setup();
    await ctx.facility.update({
      system: { defenders: { value: [], max: null } },
    });

    // Act
    await widenMenagerie(asFacility(ctx.facility));

    // Assert
    expect(ctx.facility.updates.at(-1)).toEqual({ "system.defenders.max": 16 });
  });
});

describe("the Grove's recruit price", () => {
  it("is nothing, for any creature it can house", async () => {
    // Arrange
    const ctx = setup();
    await ctx.facility.setFlag(M, "recruit", treantChoice);
    await ctx.facility.update({
      system: { progress: { value: 0, max: 7, order: "recruit", paid: false } },
    });
    const facility = asFacility(ctx.facility);

    // Act
    const price = await recruitPrice(
      facility,
      roomOrderOf(facility),
      ctx.world.port,
    );

    // Assert
    expect(price).toMatchObject({ gp: 0 });
  });

  it("refuses a Beast", async () => {
    // Arrange
    const ctx = setup();
    await ctx.facility.setFlag(M, "recruit", {
      ...treantChoice,
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });
    await ctx.facility.update({
      system: { progress: { value: 0, max: 7, order: "recruit", paid: false } },
    });
    const facility = asFacility(ctx.facility);

    // Act
    const price = await recruitPrice(
      facility,
      roomOrderOf(facility),
      ctx.world.port,
    );

    // Assert
    expect(price).toBeUndefined();
  });
});
