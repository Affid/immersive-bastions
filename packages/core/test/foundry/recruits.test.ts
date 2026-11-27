import { describe, expect, it } from "vitest";
import { recruitDone } from "../../src/foundry/recruits.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

describe("recruitDone", () => {
  it("brings a Barrack its defenders when auto-staffing is on", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "barrack", {
      defenders: { value: [], max: 12 },
    });
    await ensureStorage(world, character);

    // Act
    await recruitDone(facility as unknown as FacilityItem, {
      port: world.port,
      autoStaff: () => true,
    });

    // Assert
    expect(
      (facility.system.defenders as { value: unknown[] }).value,
    ).toHaveLength(4);
  });

  it("leaves a Barrack alone when auto-staffing is off", async () => {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "barrack", {
      defenders: { value: [], max: 12 },
    });
    await ensureStorage(world, character);

    await recruitDone(facility as unknown as FacilityItem, {
      port: world.port,
      autoStaff: () => false,
    });

    expect(facility.system.defenders).toEqual({ value: [], max: 12 });
  });

  it("brings a Menagerie its chosen creature, whatever the setting", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "menagerie", {
      defenders: { value: [], max: 16 },
    });
    world.documents.set(
      BEAR,
      new FakeActor({
        name: "Brown Bear",
        type: "npc",
        system: { traits: { size: "lg" }, details: { cr: 1 } },
      }),
    );
    await facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });

    // Act
    await recruitDone(facility as unknown as FacilityItem, {
      port: world.port,
      autoStaff: () => false,
    });

    // Assert
    expect(
      (facility.system.defenders as { value: unknown[] }).value,
    ).toHaveLength(1);
  });

  it("brings a War Room its chosen lieutenant", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "warRoom", {
      hirelings: { value: ["Actor.a", "Actor.b"], max: 10 },
    });
    await facility.setFlag(M, "recruit", { kind: "lieutenant" });

    await recruitDone(facility as unknown as FacilityItem, {
      port: world.port,
      autoStaff: () => false,
    });

    expect(
      (facility.system.hirelings as { value: unknown[] }).value,
    ).toHaveLength(3);
  });

  it("does nothing for a facility without a character", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "menagerie");
    facility.parent = null;

    await recruitDone(facility as unknown as FacilityItem, {
      port: world.port,
      autoStaff: () => true,
    });

    expect(world.notices).toEqual([]);
  });
});
