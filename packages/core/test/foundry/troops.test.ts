import { describe, expect, it } from "vitest";
import {
  GUARD_SOURCE,
  LIEUTENANT_SOURCE,
  lieutenantCount,
  newLieutenant,
  recruitTroops,
} from "../../src/foundry/troops.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

function sources(world: FakeWorld): void {
  world.documents.set(
    LIEUTENANT_SOURCE,
    new FakeActor({ name: "Warrior Veteran", type: "npc" }),
  );
  world.documents.set(
    GUARD_SOURCE,
    new FakeActor({ name: "Guard", type: "npc" }),
  );
}

function warRoom(lieutenants = 2) {
  const world = fakeWorld();
  sources(world);
  const { character, facility } = characterWithFacility(world, "warRoom", {
    hirelings: {
      value: Array.from(
        { length: lieutenants },
        (_v, i) => `Actor.lt${String(i)}`,
      ),
      max: 10,
    },
  });
  return { world, character, facility };
}

const asFacility = (item: FakeItem): FacilityItem =>
  item as unknown as FacilityItem;

const hirelingsOf = (item: FakeItem): string[] =>
  (item.system.hirelings as { value: string[] }).value;

describe("newLieutenant", () => {
  it("copies the Warrior Veteran, named and owned like the character", async () => {
    const { world, character } = warRoom();

    const lieutenant = await newLieutenant(character, world.port);

    expect(lieutenant.getFlag(M, "role")).toBe("lieutenant");
    expect(lieutenant.getFlag(M, "ownerUuid")).toBe(character.uuid);
    expect(lieutenant.name).toContain("warRoom.lieutenantName");
    expect(lieutenant.ownership).toEqual(character.ownership);
  });

  it("makes a plain actor when dnd5e's Warrior Veteran is missing", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "warRoom");

    const lieutenant = await newLieutenant(character, world.port);

    expect(lieutenant.getFlag(M, "role")).toBe("lieutenant");
  });
});

describe("recruitTroops", () => {
  it("adds a lieutenant to the War Room's slots", async () => {
    // Arrange
    const { world, character, facility } = warRoom();
    await facility.setFlag(M, "recruit", { kind: "lieutenant" });

    // Act
    const outcome = await recruitTroops(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("joined");
    expect(hirelingsOf(facility)).toHaveLength(3);
    expect(facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("musters soldiers into one army actor with a headcount", async () => {
    // Arrange
    const { world, character, facility } = warRoom();
    await facility.setFlag(M, "recruit", {
      kind: "soldiers",
      count: 40,
      mounted: true,
    });

    // Act
    const outcome = await recruitTroops(
      character,
      asFacility(facility),
      world.port,
    );

    // Assert
    expect(outcome).toBe("joined");
    const army = world.actors.find((a) => a.getFlag(M, "role") === "army");
    expect(army?.getFlag(M, "ownerUuid")).toBe(character.uuid);
    expect(facility.getFlag(M, "army")).toEqual({
      actorId: army?.id,
      guards: 40,
      horses: 40,
    });
  });

  it("refuses an eleventh lieutenant, a second army, or too many soldiers", async () => {
    // Arrange
    const full = warRoom(10);
    await full.facility.setFlag(M, "recruit", { kind: "lieutenant" });
    const armed = warRoom();
    const army = new FakeActor({ name: "Army", type: "npc" });
    armed.world.actors.push(army);
    await armed.facility.setFlag(M, "army", {
      actorId: army.id,
      guards: 10,
      horses: 0,
    });
    await armed.facility.setFlag(M, "recruit", {
      kind: "soldiers",
      count: 10,
      mounted: false,
    });
    const greedy = warRoom(1);
    await greedy.facility.setFlag(M, "recruit", {
      kind: "soldiers",
      count: 101,
      mounted: false,
    });

    // Act
    const outcomes = [
      await recruitTroops(
        full.character,
        asFacility(full.facility),
        full.world.port,
      ),
      await recruitTroops(
        armed.character,
        asFacility(armed.facility),
        armed.world.port,
      ),
      await recruitTroops(
        greedy.character,
        asFacility(greedy.facility),
        greedy.world.port,
      ),
    ];

    // Assert
    expect(outcomes).toEqual(["none", "none", "none"]);
    expect(hirelingsOf(full.facility)).toHaveLength(10);
    expect(
      greedy.world.actors.some((a) => a.getFlag(M, "role") === "army"),
    ).toBe(false);
    expect(greedy.world.notices.at(-1)?.level).toBe("warn");
  });

  it("musters a new army when the old one's actor is gone", async () => {
    const { world, character, facility } = warRoom();
    await facility.setFlag(M, "army", {
      actorId: "gone",
      guards: 10,
      horses: 0,
    });
    await facility.setFlag(M, "recruit", {
      kind: "soldiers",
      count: 5,
      mounted: false,
    });

    expect(
      await recruitTroops(character, asFacility(facility), world.port),
    ).toBe("joined");
  });

  it("recruits nothing without a choice, or with a creature's", async () => {
    const { world, character, facility } = warRoom();
    const first = await recruitTroops(
      character,
      asFacility(facility),
      world.port,
    );
    await facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: "Compendium.a.b.Actor.c",
      name: "x",
      size: "lg",
      cr: 1,
    });
    const second = await recruitTroops(
      character,
      asFacility(facility),
      world.port,
    );

    expect([first, second]).toEqual(["none", "none"]);
  });
});

describe("lieutenantCount", () => {
  it("counts the War Rooms' lieutenants only", () => {
    const { character, facility } = warRoom(3);
    character.addItem({
      name: "Smithy",
      type: "facility",
      system: {
        type: { value: "special", subtype: "smithy" },
        hirelings: { value: ["Actor.a", "Actor.b"], max: 2 },
      },
    });

    expect(
      lieutenantCount([
        asFacility(facility),
        ...character.items.all.filter((i) => i !== facility).map(asFacility),
      ]),
    ).toBe(3);
  });
});
