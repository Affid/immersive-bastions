import { describe, expect, it } from "vitest";
import { recruitDefenders, staffFacility } from "../../src/foundry/staff.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

describe("staffFacility", () => {
  it("starts a War Room with two lieutenants instead of filling its ten slots", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "warRoom", {
      hirelings: { value: [], max: 10 },
    });

    // Act
    const hired = await staffFacility(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(hired).toBe(2);
    const lieutenants = world.actors.filter(
      (a) => a.getFlag(M, "role") === "lieutenant",
    );
    expect(lieutenants).toHaveLength(2);
    expect((facility.system.hirelings as { value: string[] }).value).toEqual(
      lieutenants.map((a) => a.uuid),
    );
  });

  it("marks the facility it staffs, so the login sweep leaves it alone after", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      hirelings: { value: [], max: 1 },
    });

    // Act
    await staffFacility(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(facility.getFlag(M, "staffed")).toBe(true);
  });

  it("gives a book room the hireling its item lacks, and records the slot", async () => {
    // Arrange: the Amethyst Dragon Den's item has no hireling count
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      identifier: "amethyst-dragon-den",
      size: "cramped",
      hirelings: { value: [], max: null },
    });

    // Act
    const hired = await staffFacility(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(hired).toBe(1);
    const staff = world.actors.filter(
      (a) => a.getFlag(M, "role") === "hireling",
    );
    expect(facility.system.hirelings).toEqual({
      value: [staff[0]?.uuid],
      max: 1,
    });
  });

  it("hires actors up to the room's slots, owned like the character", async () => {
    // Arrange: a Smithy with two hireling slots, one filled
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      hirelings: { value: ["Actor.old"], max: 2 },
    });

    // Act
    const hired = await staffFacility(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(hired).toBe(1);
    const staff = world.actors.filter(
      (a) => a.getFlag(M, "role") === "hireling",
    );
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({
      type: "npc",
      ownership: character.ownership,
    });
    expect(facility.system.hirelings).toEqual({
      value: ["Actor.old", staff[0]?.uuid],
      max: 2,
    });
  });

  it("hires once when two calls overlap, and caps forged slot counts", async () => {
    // Arrange: startup and the new-facility hook staff at once
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      hirelings: { value: [], max: 2 },
    });
    const forged = characterWithFacility(world, "pub", {
      hirelings: { value: [], max: 5000 },
    });

    // Act
    await Promise.all([
      staffFacility(character, facility as unknown as FacilityItem, world.port),
      staffFacility(character, facility as unknown as FacilityItem, world.port),
    ]);
    await staffFacility(
      forged.character,
      forged.facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(facility.system.hirelings).toMatchObject({
      value: expect.any(Array) as unknown,
    });
    expect(
      (facility.system.hirelings as { value: unknown[] }).value,
    ).toHaveLength(2);
    expect(
      (forged.facility.system.hirelings as { value: unknown[] }).value,
    ).toHaveLength(12);
  });

  it("hires nobody for a full room or a basic facility", async () => {
    const world = fakeWorld();
    const full = characterWithFacility(world, "smithy", {
      hirelings: { value: ["Actor.a"], max: 1 },
    });
    const basic = characterWithFacility(world, "bedroom", {
      type: { value: "basic", subtype: "bedroom" },
    });

    expect(
      await staffFacility(
        full.character,
        full.facility as unknown as FacilityItem,
        world.port,
      ),
    ).toBe(0);
    expect(
      await staffFacility(
        basic.character,
        basic.facility as unknown as FacilityItem,
        world.port,
      ),
    ).toBe(0);
  });
});

describe("recruitDefenders", () => {
  it("adds four entries for one shared defender actor, within capacity", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "barrack", {
      defenders: { value: [], max: 12 },
    });
    await ensureStorage(world, character);

    // Act
    const first = await recruitDefenders(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );
    const second = await recruitDefenders(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const defenders = world.actors.filter(
      (a) => a.getFlag(M, "role") === "defender",
    );
    expect([first, second]).toEqual([4, 4]);
    expect(defenders).toHaveLength(1);
    expect(facility.system.defenders).toMatchObject({
      value: Array(8).fill(defenders[0]?.uuid),
    });
  });

  it("stops at the Barrack's capacity", async () => {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "barrack", {
      defenders: { value: Array(11).fill("Actor.d"), max: 12 },
    });
    await ensureStorage(world, character);

    expect(
      await recruitDefenders(
        character,
        facility as unknown as FacilityItem,
        world.port,
      ),
    ).toBe(1);
    expect(
      await recruitDefenders(
        character,
        facility as unknown as FacilityItem,
        world.port,
      ),
    ).toBe(0);
  });
});
