import { describe, expect, it } from "vitest";
import { RULES_SLOT_TABLE } from "../../src/domain/slot-table.ts";
import { applySlots } from "../../src/foundry/slot-apply.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  fakeWorld,
  FakeActor,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

const asFacility = (item: FakeItem): FacilityItem =>
  item as unknown as FacilityItem;

const hirelingsOf = (world: FakeWorld) =>
  world.actors.filter((a) => a.getFlag(M, "role") === "hireling");

describe("applySlots", () => {
  it("gives a Pub gone Vast four hireling slots and hires three", async () => {
    // Arrange: a Pub with its one Roomy hireling
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "pub", {
      size: "vast",
      hirelings: { value: ["Actor.old"], max: 1 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: true,
    });

    // Assert
    expect(facility.updates[0]).toEqual({ "system.hirelings.max": 4 });
    const hired = hirelingsOf(world);
    expect(hired).toHaveLength(3);
    expect(facility.system.hirelings).toEqual({
      value: ["Actor.old", ...hired.map((a) => a.uuid)],
      max: 4,
    });
  });

  it("gives a Museum gone Vast the book's three hirelings, whatever the table", async () => {
    // Arrange: a GM's table with no row for it
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "", {
      identifier: "museum",
      size: "vast",
      hirelings: { value: ["Actor.old"], max: 1 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: {},
      autoStaff: true,
    });

    // Assert
    expect(facility.updates[0]).toEqual({ "system.hirelings.max": 3 });
    expect(hirelingsOf(world)).toHaveLength(2);
  });

  it("gives a Barrack gone Vast 25 defender slots and no new defenders", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "barrack", {
      size: "vast",
      hirelings: { value: ["Actor.old"], max: 1 },
      defenders: { value: [], max: 12 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: true,
    });

    // Assert
    expect(facility.updates).toEqual([{ "system.defenders.max": 25 }]);
    expect(facility.system.defenders).toEqual({ value: [], max: 25 });
    expect(world.actors.filter((a) => a.type === "npc")).toEqual([]);
  });

  it("raises both counts in one update", async () => {
    // Arrange: a Barrack the GM never gave slots
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "barrack", {
      size: "roomy",
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: false,
    });

    // Assert
    expect(facility.updates).toEqual([
      { "system.hirelings.max": 1, "system.defenders.max": 12 },
    ]);
  });

  it("keeps a Workshop's seven hireling slots, never lowering them", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "workshop", {
      size: "vast",
      hirelings: { value: [], max: 7 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: true,
    });

    // Assert
    expect(facility.updates).toEqual([]);
    expect(hirelingsOf(world)).toEqual([]);
  });

  it("changes nothing for a facility type the table has no row for", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "smithy", {
      size: "vast",
      hirelings: { value: [], max: 2 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: true,
    });

    // Assert
    expect(facility.updates).toEqual([]);
    expect(hirelingsOf(world)).toEqual([]);
  });

  it("hires nobody with auto-staffing off", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "pub", {
      size: "vast",
      hirelings: { value: [], max: 1 },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: false,
    });

    // Assert
    expect(facility.system.hirelings).toEqual({ value: [], max: 4 });
    expect(hirelingsOf(world)).toEqual([]);
  });

  it("hires nobody for a facility no character holds", async () => {
    // Arrange: a Pub on an NPC
    const world = fakeWorld();
    const npc = new FakeActor({ name: "Innkeeper", type: "npc" });
    const facility = npc.addItem({
      name: "Pub",
      type: "facility",
      system: {
        type: { value: "special", subtype: "pub" },
        size: "vast",
        hirelings: { value: [], max: 1 },
      },
    });

    // Act
    await applySlots(asFacility(facility), {
      port: world.port,
      table: RULES_SLOT_TABLE,
      autoStaff: true,
    });

    // Assert
    expect(facility.system.hirelings).toEqual({ value: [], max: 4 });
    expect(hirelingsOf(world)).toEqual([]);
  });
});
