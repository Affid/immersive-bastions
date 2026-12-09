import { describe, expect, it, vi } from "vitest";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import {
  readyForRecruit,
  recruitDone,
  type RecruitDeps,
} from "../../src/foundry/recruits.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  chooseRecruit,
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

/** What completion gives `recruitDone`, with the GM's chunk at hand. */
const recruitDeps = (world: FakeWorld, autoStaff: boolean): RecruitDeps => ({
  port: world.port,
  autoStaff: () => autoStaff,
  services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
  recipients: () => ["gm1", "player1"],
  turnOf: () => 0,
});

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
    await recruitDone(
      facility as unknown as FacilityItem,
      recruitDeps(world, true),
    );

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

    await recruitDone(
      facility as unknown as FacilityItem,
      recruitDeps(world, false),
    );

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
    await chooseRecruit(world, facility, {
      kind: "creature",
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });

    // Act
    await recruitDone(
      facility as unknown as FacilityItem,
      recruitDeps(world, false),
    );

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
    await chooseRecruit(world, facility, { kind: "lieutenant" });

    await recruitDone(
      facility as unknown as FacilityItem,
      recruitDeps(world, false),
    );

    expect(
      (facility.system.hirelings as { value: unknown[] }).value,
    ).toHaveLength(3);
  });

  it("does nothing for a facility without a character", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "menagerie");
    facility.parent = null;

    await recruitDone(
      facility as unknown as FacilityItem,
      recruitDeps(world, true),
    );

    expect(world.notices).toEqual([]);
  });

  it("rolls for a Teleportation Circle's caster in the GM's chunk", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(
      world,
      "teleportationCircle",
    );
    await ensureStorage(world, character);
    world.rolls.push([2]);
    const deps = recruitDeps(world, false);

    // Act
    await recruitDone(facility as unknown as FacilityItem, deps);

    // Assert
    expect(deps.services).toHaveBeenCalledTimes(1);
    expect(world.messages).toEqual([
      expect.objectContaining({ whisper: ["gm1", "player1"] }),
    ]);
    expect(JSON.stringify(world.messages)).toContain(
      "immersive-bastions.circle.came",
    );
  });

  it("finishes a Guildhall's assignment in the GM's chunk", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "guildhall");
    const bastion = await ensureStorage(world, character);
    await chooseRecruit(world, facility, { kind: "guild", guild: "bakers" });
    const deps = recruitDeps(world, false);

    // Act
    await recruitDone(facility as unknown as FacilityItem, deps);

    // Assert
    expect(deps.services).toHaveBeenCalledTimes(1);
    expect(bastion.system.currency).toMatchObject({ gp: 500 });
    expect(JSON.stringify(world.messages)).toContain(
      "immersive-bastions.guild.gold",
    );
  });

  it("loads nothing for the other rooms", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "smithy");
    const deps = recruitDeps(world, true);

    await recruitDone(facility as unknown as FacilityItem, deps);

    expect(deps.services).not.toHaveBeenCalled();
  });
});

describe("readyForRecruit", () => {
  it("loads the GM's chunk for a Teleportation Circle or a Guildhall only", async () => {
    // Arrange
    const world = fakeWorld();
    const services = vi.fn(() => Promise.resolve({}));
    const rooms = ["teleportationCircle", "guildhall", "smithy", "menagerie"];

    // Act
    for (const subtype of rooms) {
      const { facility } = characterWithFacility(world, subtype);
      await readyForRecruit(facility as unknown as FacilityItem, services);
    }

    // Assert
    expect(services).toHaveBeenCalledTimes(2);
  });

  it("fails when the chunk fails to load", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "guildhall");
    const failure = new Error("chunk failed");

    await expect(
      readyForRecruit(facility as unknown as FacilityItem, () =>
        Promise.reject(failure),
      ),
    ).rejects.toBe(failure);
  });
});
