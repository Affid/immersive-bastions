import { describe, expect, it, vi } from "vitest";
import { PRESENT, type Presence } from "../../src/domain/turn-mode.ts";
import {
  disbandArmy,
  dismissEntry,
  dismissUnplaced,
  moveStaff,
  onStaffDeparted,
  readRoster,
  setArmyHeadcount,
  type RosterDeps,
} from "../../src/foundry/roster.ts";
import { ensureBastionActor } from "../../src/foundry/bastion-actor.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

interface Setup {
  readonly world: FakeWorld;
  readonly character: FakeActor;
  readonly deps: RosterDeps;
  presence: Presence;
  gm: boolean;
  gmOnline: boolean;
}

function staff(
  world: FakeWorld,
  owner: FakeActor,
  name: string,
  role = "hireling",
): FakeActor {
  // Owned like the character, as the module keeps its staff.
  const actor = new FakeActor({
    name,
    type: "npc",
    ownership: { ...owner.ownership },
    flags: { [M]: { ownerUuid: owner.uuid, role } },
  });
  world.actors.push(actor);
  world.documents.set(actor.uuid, actor);
  return actor;
}

/** A Smithy (two slots, full), a Garden (two slots, one free), a Library (one slot, full). */
function setUp(): Setup & {
  smithy: string;
  garden: string;
  library: string;
  a: FakeActor;
  b: FakeActor;
  c: FakeActor;
  d: FakeActor;
} {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy");
  const [a, b, c, d] = ["Alden", "Brina", "Corvin", "Dagny"].map((n) =>
    staff(world, character, n),
  ) as [FakeActor, FakeActor, FakeActor, FakeActor];
  facility.system.hirelings = { value: [a.uuid, b.uuid], max: 2 };
  const garden = character.addItem({
    name: "Garden",
    type: "facility",
    system: {
      type: { value: "special", subtype: "garden" },
      hirelings: { value: [c.uuid], max: 2 },
    },
  });
  const library = character.addItem({
    name: "Library",
    type: "facility",
    system: {
      type: { value: "special", subtype: "library" },
      hirelings: { value: [d.uuid], max: 1 },
    },
  });
  const setup = {
    world,
    character,
    presence: PRESENT,
    gm: false,
    gmOnline: true,
    smithy: facility.id,
    garden: garden.id,
    library: library.id,
    a,
    b,
    c,
    d,
  } as Setup & {
    smithy: string;
    garden: string;
    library: string;
    a: FakeActor;
    b: FakeActor;
    c: FakeActor;
    d: FakeActor;
  };
  const deps: RosterDeps = {
    port: world.port,
    isGM: () => setup.gm,
    canManage: () => true,
    presence: () => setup.presence,
    gmOnline: () => setup.gmOnline,
    userOwns: (_actor, userId) => userId === "player1",
  };
  return Object.assign(setup, { deps });
}

/** The character's bastion; its staff name the character too. */
async function bastionOf(s: Setup): Promise<FakeActor> {
  await ensureBastionActor(s.character, s.world.port);
  const bastion = s.world.actors.find((a) => a.type === "group");
  if (!bastion) throw new Error("No bastion actor");
  return bastion;
}

const hirelingsOf = (character: FakeActor, id: string): unknown =>
  (character.items.get(id)?.system.hirelings as { value: unknown }).value;

describe("readRoster", () => {
  it("lists rooms with slots and the people in them", () => {
    // Arrange
    const s = setUp();
    s.character.addItem({
      name: "Bedroom",
      type: "facility",
      system: { type: { value: "basic", subtype: "" } },
    });

    // Act
    const roster = readRoster(s.character, s.deps);

    // Assert
    expect(roster.rooms.map((r) => r.name)).toEqual([
      "Smithy",
      "Garden",
      "Library",
    ]);
    expect(roster.rooms[1]).toMatchObject({
      hirelings: [s.c.uuid],
      hirelingMax: 2,
      defenders: [],
      defenderMax: 0,
    });
    expect(roster.people.get(s.a.uuid)).toMatchObject({
      name: "Alden",
      role: "hireling",
      own: true,
    });
  });

  it("names people it can't load, and finds the module's staff with no room", () => {
    // Arrange
    const s = setUp();
    const garden = s.character.items.get(s.garden);
    (garden?.system.hirelings as { value: string[] }).value = [
      "Compendium.x.y.Actor.z",
    ];
    const shared = staff(s.world, s.character, "Defender", "defender");

    // Act
    const roster = readRoster(s.character, s.deps);

    // Assert: Corvin left the Garden; the shared defender isn't "lost"
    expect(roster.people.get("Compendium.x.y.Actor.z")).toMatchObject({
      own: false,
      role: "other",
    });
    expect(roster.unplaced).toEqual([s.c.uuid]);
    expect(roster.unplaced).not.toContain(shared.uuid);
  });
});

describe("a flooded room", () => {
  it("is read, but only its first entries are looked up", () => {
    // Arrange: a forged hireling list of thousands of entries
    const s = setUp();
    const lookups = vi.spyOn(s.world.port, "fromUuidSync");
    const library = s.character.items.get(s.library);
    (library?.system.hirelings as { value: string[] }).value = Array.from(
      { length: 5000 },
      (_v, i) => `Actor.x${String(i)}`,
    );

    // Act
    const roster = readRoster(s.character, s.deps);

    // Assert
    expect(
      roster.rooms.find((r) => r.id === s.library)?.hirelings,
    ).toHaveLength(5000);
    expect(lookups.mock.calls.length).toBeLessThan(200);
  });
});

describe("moveStaff", () => {
  it("moves a hireling to a room with space in one update", async () => {
    // Arrange
    const s = setUp();

    // Act
    const outcome = await moveStaff(
      s.character,
      { roomId: s.smithy, index: 1, uuid: s.b.uuid },
      { kind: "move", roomId: s.garden },
      s.deps,
    );

    // Assert
    expect(outcome).toBe("moved");
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.a.uuid]);
    expect(hirelingsOf(s.character, s.garden)).toEqual([s.c.uuid, s.b.uuid]);
  });

  it("swaps with a hireling of a full room", async () => {
    const s = setUp();
    const outcome = await moveStaff(
      s.character,
      { roomId: s.smithy, index: 0, uuid: s.a.uuid },
      { kind: "swap", roomId: s.library, index: 0, uuid: s.d.uuid },
      s.deps,
    );
    expect(outcome).toBe("moved");
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.d.uuid, s.b.uuid]);
    expect(hirelingsOf(s.character, s.library)).toEqual([s.a.uuid]);
  });

  it("refuses a full room, a stale entry, and an owner who is away", async () => {
    // Arrange
    const s = setUp();
    const from = { roomId: s.smithy, index: 0, uuid: s.a.uuid };

    // Act and assert
    expect(
      await moveStaff(
        s.character,
        from,
        { kind: "move", roomId: s.library },
        s.deps,
      ),
    ).toBe("full");
    expect(
      await moveStaff(
        s.character,
        { ...from, uuid: s.c.uuid },
        { kind: "move", roomId: s.garden },
        s.deps,
      ),
    ).toBe("gone");
    s.presence = { away: true, canCommunicate: false, outOfCommission: false };
    expect(
      await moveStaff(
        s.character,
        from,
        { kind: "move", roomId: s.garden },
        s.deps,
      ),
    ).toBe("away");
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.a.uuid, s.b.uuid]);
  });

  it("lets the GM move staff of an owner who is away", async () => {
    const s = setUp();
    s.presence = { away: true, canCommunicate: false, outOfCommission: true };
    s.gm = true;
    expect(
      await moveStaff(
        s.character,
        { roomId: s.smithy, index: 0, uuid: s.a.uuid },
        { kind: "move", roomId: s.garden },
        s.deps,
      ),
    ).toBe("moved");
  });

  it("refuses users who don't own the character", async () => {
    const s = setUp();
    const deps = { ...s.deps, canManage: () => false };
    expect(
      await moveStaff(
        s.character,
        { roomId: s.smithy, index: 0, uuid: s.a.uuid },
        { kind: "move", roomId: s.garden },
        deps,
      ),
    ).toBe("forbidden");
  });
});

describe("dismissEntry", () => {
  it("takes a player's hireling out and marks it departed for the GM", async () => {
    // Arrange
    const s = setUp();

    // Act
    const outcome = await dismissEntry(
      s.character,
      { roomId: s.smithy, prop: "hirelings", index: 0, uuid: s.a.uuid },
      s.deps,
    );

    // Assert
    expect(outcome).toBe("dismissed");
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.b.uuid]);
    expect(s.a.getFlag(M, "status")).toBe("departed");
    expect(s.a.deleted).toBe(false);
  });

  it("deletes the actor at once on the GM's client", async () => {
    const s = setUp();
    s.gm = true;
    await dismissEntry(
      s.character,
      { roomId: s.smithy, prop: "hirelings", index: 0, uuid: s.a.uuid },
      s.deps,
    );
    expect(s.a.deleted).toBe(true);
  });

  it("keeps a linked hireling the GM dismisses, as it was before", async () => {
    // Arrange: Alden was linked by the adoption wizard
    const s = setUp();
    s.gm = true;
    const bastion = await bastionOf(s);
    await bastion.setFlag(M, `adoptedStaff.${s.a.id}`, {
      ownership: { default: 0 },
    });

    // Act
    await dismissEntry(
      s.character,
      { roomId: s.smithy, prop: "hirelings", index: 0, uuid: s.a.uuid },
      s.deps,
    );

    // Assert
    expect(s.a.deleted).toBe(false);
    expect(s.a.getFlag(M, "role")).toBeUndefined();
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.b.uuid]);
  });

  it("removes exactly one defender entry and keeps the shared actor", async () => {
    // Arrange: two Barrack entries for the shared defender
    const s = setUp();
    s.gm = true;
    const shared = staff(s.world, s.character, "Defender", "defender");
    const barrack = s.character.addItem({
      name: "Barrack",
      type: "facility",
      system: {
        type: { value: "special", subtype: "barrack" },
        defenders: { value: [shared.uuid, shared.uuid], max: 12 },
      },
    });

    // Act
    await dismissEntry(
      s.character,
      { roomId: barrack.id, prop: "defenders", index: 1, uuid: shared.uuid },
      s.deps,
    );

    // Assert
    expect((barrack.system.defenders as { value: unknown }).value).toEqual([
      shared.uuid,
    ]);
    expect(shared.deleted).toBe(false);
  });

  it.each([
    ["a GM", true],
    ["a player", false],
  ])("only takes %s's own NPC out of the slot", async (_who, gm) => {
    // Arrange: an NPC added from Add an NPC, which the module didn't hire
    const s = setUp();
    s.gm = gm;
    const own = new FakeActor({ name: "Cook", type: "npc" });
    s.world.actors.push(own);
    s.world.documents.set(own.uuid, own);
    const library = s.character.items.get(s.library);
    (library?.system.hirelings as { value: string[] }).value = [own.uuid];

    // Act
    await dismissEntry(
      s.character,
      { roomId: s.library, prop: "hirelings", index: 0, uuid: own.uuid },
      s.deps,
    );

    // Assert
    expect(hirelingsOf(s.character, s.library)).toEqual([]);
    expect(own.deleted).toBe(false);
    expect(own.getFlag(M, "status")).toBeUndefined();
  });

  it("refuses with no GM online, a stale entry, or an owner away", async () => {
    // Arrange
    const s = setUp();
    const entry = {
      roomId: s.smithy,
      prop: "hirelings" as const,
      index: 0,
      uuid: s.a.uuid,
    };

    // Act and assert
    s.gmOnline = false;
    expect(await dismissEntry(s.character, entry, s.deps)).toBe("no-gm");
    s.gmOnline = true;
    expect(
      await dismissEntry(s.character, { ...entry, index: 1 }, s.deps),
    ).toBe("gone");
    s.presence = { away: false, canCommunicate: false, outOfCommission: true };
    expect(await dismissEntry(s.character, entry, s.deps)).toBe(
      "out-of-commission",
    );
    expect(hirelingsOf(s.character, s.smithy)).toEqual([s.a.uuid, s.b.uuid]);
  });
});

describe("dismissUnplaced", () => {
  it("lets go of the module's staff found in no room", async () => {
    const s = setUp();
    const lost = staff(s.world, s.character, "Wolf", "creature");
    expect(await dismissUnplaced(s.character, lost.uuid, s.deps)).toBe(
      "dismissed",
    );
    expect(lost.getFlag(M, "status")).toBe("departed");
  });

  it("marks it again so the GM's client hears it, if it was marked before", async () => {
    // Arrange: an earlier dismissal the GM's client never got to
    const s = setUp();
    const lost = staff(s.world, s.character, "Wolf", "creature");
    await lost.setFlag(M, "status", "departed");
    const unset = vi.spyOn(lost, "unsetFlag");

    // Act
    await dismissUnplaced(s.character, lost.uuid, s.deps);

    // Assert: an unchanged flag would send no update and fire no hook
    expect(unset).toHaveBeenCalledWith(M, "status");
    expect(lost.getFlag(M, "status")).toBe("departed");
  });

  it("refuses staff that still has a room, or isn't the module's", async () => {
    const s = setUp();
    const other = new FakeActor({ name: "Pet", type: "npc" });
    s.world.documents.set(other.uuid, other);
    expect(await dismissUnplaced(s.character, s.a.uuid, s.deps)).toBe("gone");
    expect(await dismissUnplaced(s.character, other.uuid, s.deps)).toBe("gone");
  });
});

describe("onStaffDeparted", () => {
  const depart = { flags: { [M]: { status: "departed" } } };

  it("deletes a departed hireling the owner let go, on the active GM's client", async () => {
    // Arrange: Alden left every room and is marked departed
    const s = setUp();
    s.world.documents.set(s.character.uuid, s.character);
    (
      s.character.items.get(s.smithy)?.system.hirelings as {
        value: string[];
      }
    ).value = [s.b.uuid];
    await s.a.setFlag(M, "status", "departed");

    // Act
    await onStaffDeparted(s.a, depart, "player1", s.deps);

    // Assert
    expect(s.a.deleted).toBe(true);
  });

  it("keeps a departed hireling that was linked, as it was before", async () => {
    // Arrange
    const s = setUp();
    s.world.documents.set(s.character.uuid, s.character);
    const bastion = await bastionOf(s);
    await bastion.setFlag(M, `adoptedStaff.${s.a.id}`, {
      ownership: { default: 0 },
    });
    (
      s.character.items.get(s.smithy)?.system.hirelings as {
        value: string[];
      }
    ).value = [s.b.uuid];
    await s.a.setFlag(M, "status", "departed");

    // Act
    await onStaffDeparted(s.a, depart, "player1", s.deps);

    // Assert
    expect(s.a.deleted).toBe(false);
    expect(s.a.ownership).toEqual({ default: 0 });
  });

  it("deletes no NPC the owner shares with others, flags or not", async () => {
    // Arrange: a pet the player owns with another player, given staff flags
    const s = setUp();
    s.world.documents.set(s.character.uuid, s.character);
    const pet = new FakeActor({
      name: "Shared pet",
      type: "npc",
      ownership: { default: 0, player1: 3, player2: 3 },
      flags: {
        [M]: {
          ownerUuid: s.character.uuid,
          role: "hireling",
          status: "departed",
        },
      },
    });
    s.world.actors.push(pet);

    // Act
    await onStaffDeparted(pet, depart, "player1", s.deps);

    // Assert
    expect(pet.deleted).toBe(false);
  });

  it("deletes nothing still in a room, set by a stranger, or not the module's", async () => {
    // Arrange
    const s = setUp();
    s.world.documents.set(s.character.uuid, s.character);
    await s.a.setFlag(M, "status", "departed");
    const lost = staff(s.world, s.character, "Wolf", "creature");
    await lost.setFlag(M, "status", "departed");
    const self = new FakeActor({
      name: "Hero",
      type: "character",
      flags: {
        [M]: {
          ownerUuid: s.character.uuid,
          role: "hireling",
          status: "departed",
        },
      },
    });

    // Act
    await onStaffDeparted(s.a, depart, "player1", s.deps);
    await onStaffDeparted(lost, depart, "stranger", s.deps);
    await onStaffDeparted(self, depart, "player1", s.deps);
    await onStaffDeparted(lost, { name: "Wolf" }, "player1", s.deps);
    s.world.gm = false;
    await onStaffDeparted(lost, depart, "player1", s.deps);

    // Assert
    expect(s.a.deleted).toBe(false);
    expect(lost.deleted).toBe(false);
    expect(self.deleted).toBe(false);
  });
});

describe("the War Room's army in the roster", () => {
  async function withArmy() {
    const s = setUp();
    const army = staff(s.world, s.character, "Hero's army", "army");
    const warRoom = s.character.addItem({
      name: "War Room",
      type: "facility",
      system: {
        type: { value: "special", subtype: "warRoom" },
        hirelings: { value: [], max: 10 },
      },
    });
    await warRoom.setFlag(M, "army", {
      actorId: army.id,
      guards: 200,
      horses: 0,
    });
    // The same object: the deps read `gm` and `gmOnline` from it.
    return Object.assign(s, { army, warRoom });
  }

  it("is read with its headcount and daily upkeep, and isn't lost staff", async () => {
    const s = await withArmy();

    const roster = readRoster(s.character, s.deps);

    expect(roster.armies).toEqual([
      {
        roomId: s.warRoom.id,
        name: "Hero's army",
        guards: 200,
        horses: 0,
        upkeepGp: 200,
      },
    ]);
    expect(roster.unplaced).not.toContain(s.army.uuid);
  });

  it("is disbanded by its owner: the flag goes, the actor is marked for the GM", async () => {
    const s = await withArmy();

    expect(await disbandArmy(s.character, s.warRoom.id, s.deps)).toBe(
      "dismissed",
    );

    expect(s.warRoom.getFlag(M, "army")).toBeUndefined();
    expect(s.army.getFlag(M, "status")).toBe("departed");
  });

  it("can't be disbanded twice, or without a GM online", async () => {
    const s = await withArmy();
    s.gmOnline = false;
    expect(await disbandArmy(s.character, s.warRoom.id, s.deps)).toBe("no-gm");
    s.gmOnline = true;
    await disbandArmy(s.character, s.warRoom.id, s.deps);
    expect(await disbandArmy(s.character, s.warRoom.id, s.deps)).toBe("gone");
  });

  it("takes losses from the GM only, never more horses than guards", async () => {
    // Arrange: a mounted army
    const s = await withArmy();
    await s.warRoom.setFlag(M, "army", {
      actorId: s.army.id,
      guards: 40,
      horses: 40,
    });

    // Act and assert
    expect(await setArmyHeadcount(s.character, s.warRoom.id, 25, s.deps)).toBe(
      "forbidden",
    );
    s.gm = true;
    expect(await setArmyHeadcount(s.character, s.warRoom.id, 25, s.deps)).toBe(
      "moved",
    );
    expect(s.warRoom.getFlag(M, "army")).toEqual({
      actorId: s.army.id,
      guards: 25,
      horses: 25,
    });
    expect(await setArmyHeadcount(s.character, s.warRoom.id, 0, s.deps)).toBe(
      "gone",
    );
    expect(await setArmyHeadcount(s.character, s.warRoom.id, 1.5, s.deps)).toBe(
      "gone",
    );
  });
});
