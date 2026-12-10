import { describe, expect, it } from "vitest";
import {
  ensureGeneralContainer,
  ensureRoomContainer,
} from "../../src/foundry/bastion-actor.ts";
import {
  onFacilityDeleted,
  syncStaffOwnership,
} from "../../src/foundry/lifecycle.ts";
import {
  lockedOf,
  pendingOf,
  setLocked,
} from "../../src/foundry/room-store.ts";
import { staffFacility } from "../../src/foundry/staff.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { createEntry, transition } from "../../src/domain/ledger.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    hirelings: { value: [], max: 2 },
  });
  const bastion = await ensureStorage(world, character);
  const room = await ensureRoomContainer(
    bastion,
    facility as unknown as FacilityItem,
  );
  await staffFacility(
    character,
    facility as unknown as FacilityItem,
    world.port,
  );
  for (const actor of world.actors) world.documents.set(actor.uuid, actor);
  return { world, character, facility, bastion, room };
}

describe("onFacilityDeleted", () => {
  it("keeps the room's goods in general storage and removes its container", async () => {
    // Arrange: a sword in the Smithy's container
    const { world, character, facility, bastion, room } = await setup();
    await bastion.createEmbeddedDocuments("Item", [
      { name: "Longsword", type: "weapon", system: { container: room.id } },
    ]);

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const general = await ensureGeneralContainer(bastion, world.port);
    expect(
      bastion.items.find((i) => i.name === "Longsword")?.system,
    ).toMatchObject({ container: general.id });
    expect(bastion.items.find((i) => i.id === room.id)).toBeUndefined();
  });

  it("forgets the room's mark of a visitor sent away by an attack", async () => {
    // Arrange
    const { world, character, facility, bastion } = await setup();
    await bastion.setFlag(M, `departed.${facility.id}`, 1);
    await bastion.setFlag(M, "departed.other", 2);

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(bastion.getFlag(M, "departed")).toEqual({ other: 2 });
  });

  it("ends the study of the removed room's treasure, but not one elsewhere", async () => {
    // Arrange
    const { world, character, facility, bastion } = await setup();
    const study = (facilityId: string) => ({
      facilityId,
      origin: "khyber",
      days: 3,
      startedAt: 1,
    });
    const other = characterWithFacility(world, "smithy");
    const otherBastion = await ensureStorage(world, other.character);
    await bastion.setFlag(M, "study", study(facility.id));
    await otherBastion.setFlag(M, "study", study("elsewhere1"));

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );
    await onFacilityDeleted(
      other.character,
      other.facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(bastion.getFlag(M, "study")).toBeUndefined();
    expect(otherBastion.getFlag(M, "study")).toEqual(study("elsewhere1"));
  });

  it("forgets the room's week plan", async () => {
    // Arrange
    const { world, character, facility } = await setup();
    await character.setFlag(M, `weekPlan.${facility.id}`, {
      queue: [
        {
          id: "q1",
          activityId: "dnd5eFacOrder000",
          order: "research",
          config: { costs: { days: 7, gold: 0 } },
          label: "Research",
        },
      ],
      repeat: [],
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(character.getFlag(M, `weekPlan.${facility.id}`)).toBeUndefined();
  });

  it("releases the hirelings the module hired for the room", async () => {
    const { world, character, facility } = await setup();

    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    const hirelings = world.actors.filter(
      (a) => a.getFlag(M, "role") === "hireling",
    );
    expect(hirelings).toHaveLength(2);
    expect(hirelings.every((a) => a.deleted)).toBe(true);
  });

  it("keeps a linked hireling when its room goes, as it was before", async () => {
    // Arrange: one hireling was linked by the adoption wizard
    const { world, character, facility, bastion } = await setup();
    const [linked, hired] = world.actors.filter(
      (a) => a.getFlag(M, "role") === "hireling",
    ) as [FakeActor, FakeActor];
    await bastion.setFlag(M, `adoptedStaff.${linked.id}`, {
      ownership: { default: 0 },
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(linked.deleted).toBe(false);
    expect(linked.getFlag(M, "role")).toBeUndefined();
    expect(hired.deleted).toBe(true);
  });

  it("releases a Menagerie's creatures, but not the shared defender", async () => {
    // Arrange: a Menagerie with a creature and a shared defender entry
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "menagerie");
    const actor = (role: string) => {
      const a = new FakeActor({
        name: role,
        type: "npc",
        flags: { [M]: { ownerUuid: character.uuid, role } },
      });
      world.actors.push(a);
      world.documents.set(a.uuid, a);
      return a;
    };
    const bear = actor("creature");
    const defender = actor("defender");
    facility.system.defenders = { value: [bear.uuid, defender.uuid], max: 16 };

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(bear.deleted).toBe(true);
    expect(defender.deleted).toBe(false);
  });

  it("disbands a removed War Room's army", async () => {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "warRoom");
    const army = new FakeActor({
      name: "Army",
      type: "npc",
      flags: { [M]: { ownerUuid: character.uuid, role: "army" } },
    });
    world.actors.push(army);
    await facility.setFlag(M, "army", {
      actorId: army.id,
      guards: 100,
      horses: 0,
    });

    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    expect(army.deleted).toBe(true);
  });

  it("keeps a hireling another room also uses", async () => {
    // Arrange: the second room shares one of the Smithy's hirelings
    const { world, character, facility } = await setup();
    const shared =
      (facility.system.hirelings as { value: string[] }).value[0] ?? "";
    character.addItem({
      name: "Workshop",
      type: "facility",
      system: {
        type: { value: "special", subtype: "workshop" },
        hirelings: { value: [shared], max: 3 },
      },
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    expect(
      world.actors.filter(
        (a) => a.getFlag(M, "role") === "hireling" && !a.deleted,
      ),
    ).toHaveLength(1);
  });
});

describe("results a removed facility still held", () => {
  it("are delivered to general storage, and open ledger entries closed", async () => {
    // Arrange: an undelivered result, a frozen order and unpaid locked results
    const { world, character, facility, bastion } = await setup();
    world.documents.set(
      "Item.sword",
      new FakeItem({ name: "Longsword", type: "weapon" }),
    );
    await bastion.setFlag(M, "deliveries", {
      [facility.id]: {
        k: {
          order: "craft",
          items: [{ uuid: "Item.sword", quantity: 2 }],
          gold: 30,
          completedAt: 1,
          before: { value: 0, max: 7, order: "craft" },
          confirmed: true,
          delivered: 0,
        },
      },
    });
    const entry = (id: string, status: "awaiting" | "locked") =>
      createEntry({
        id,
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 50,
        status,
        createdAt: 1,
      });
    await bastion.setFlag(M, "ledger", {
      a: entry("a", "awaiting"),
      l: entry("l", "locked"),
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert
    const general = await ensureGeneralContainer(bastion, world.port);
    expect(
      bastion.items.find((i) => i.name === "Longsword")?.system,
    ).toMatchObject({ quantity: 2, container: general.id });
    expect(bastion.system.currency).toMatchObject({ gp: 30 });
    expect(bastion.getFlag(M, "ledger.a")).toMatchObject({
      status: "refunded",
    });
    expect(bastion.getFlag(M, "ledger.l")).toMatchObject({
      status: "forfeited",
    });
    expect(world.notices.filter((n) => n.level === "warn")).toHaveLength(2);
  });
});

describe("paid locked results of a removed facility", () => {
  it("are delivered to general storage; unconfirmed results are not", async () => {
    // Arrange: paid locked results, and a result whose turn was never saved
    const { world, character, facility, bastion } = await setup();
    world.documents.set(
      "Item.ring",
      new FakeItem({ name: "Ring", type: "equipment" }),
    );
    world.documents.set(
      "Item.cap",
      new FakeItem({ name: "Cap", type: "equipment" }),
    );
    const paid = transition(
      createEntry({
        id: "p",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 50,
        status: "locked",
        createdAt: 1,
      }),
      "paid",
      2,
    );
    await bastion.setFlag(M, "ledger", { p: paid });
    await setLocked(bastion, facility.id, {
      items: [{ uuid: "Item.ring", quantity: 1 }],
      ledgerId: "p",
      completedAt: 1,
    });
    await bastion.setFlag(M, "deliveries", {
      [facility.id]: {
        u: {
          order: "craft",
          items: [{ uuid: "Item.cap", quantity: 1 }],
          gold: 0,
          completedAt: 1,
          before: { value: 0, max: 7, order: "craft" },
          confirmed: false,
          delivered: 0,
        },
      },
    });
    await bastion.setFlag(M, "visits", {
      [facility.id]: { daysLeft: 7 },
      otherRoom0000001: { daysLeft: 3 },
    });

    // Act
    await onFacilityDeleted(
      character,
      facility as unknown as FacilityItem,
      world.port,
    );

    // Assert: delivered, and the room's records forgotten
    expect(bastion.items.find((i) => i.name === "Ring")).toBeDefined();
    expect(bastion.items.find((i) => i.name === "Cap")).toBeUndefined();
    expect(lockedOf(bastion, facility.id)).toBeUndefined();
    expect(pendingOf(bastion, facility.id)).toEqual([]);
    expect(bastion.getFlag(M, "visits")).toEqual({
      otherRoom0000001: { daysLeft: 3 },
    });
  });
});

describe("syncStaffOwnership", () => {
  it("gives the module's staff the character's ownership", async () => {
    // Arrange
    const { world, character } = await setup();
    character.ownership.player2 = 3;
    delete character.ownership.player1;

    // Act
    await syncStaffOwnership(character, world.port.staffOf(character));

    // Assert
    for (const staff of world.port.staffOf(character))
      expect(staff.ownership).toEqual({ default: 0, player2: 3 });
  });
});
