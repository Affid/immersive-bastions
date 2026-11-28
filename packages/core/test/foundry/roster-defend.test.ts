import { describe, expect, it } from "vitest";
import { PRESENT } from "../../src/domain/turn-mode.ts";
import { readRoster, type RosterDeps } from "../../src/foundry/roster.ts";
import { setDefending } from "../../src/foundry/roster-defend.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

function npc(world: FakeWorld, name: string, flags: object): FakeActor {
  const actor = new FakeActor({ name, type: "npc", flags: { [M]: flags } });
  world.actors.push(actor);
  world.documents.set(actor.uuid, actor);
  return actor;
}

/**
 * A Menagerie holding the character's wolf, another character's stray,
 * a hireling and the shared defender; a Barrack holding the character's
 * boar. The user is the owner, at home.
 */
function setUp() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "menagerie");
  const owner = character.uuid;
  const wolf = npc(world, "Wolf", { ownerUuid: owner, role: "creature" });
  const stray = npc(world, "Stray", {
    ownerUuid: "Actor.other",
    role: "creature",
  });
  const hireling = npc(world, "Alden", { ownerUuid: owner, role: "hireling" });
  const shared = npc(world, "Defender", { ownerUuid: owner, role: "defender" });
  const boar = npc(world, "Boar", { ownerUuid: owner, role: "creature" });
  facility.system.defenders = {
    value: [wolf.uuid, stray.uuid, hireling.uuid, shared.uuid],
    max: 16,
  };
  const barrack = character.addItem({
    name: "Barrack",
    type: "facility",
    system: {
      type: { value: "special", subtype: "barrack" },
      defenders: { value: [boar.uuid], max: 12 },
    },
  });
  const state = { gm: false, manage: true, presence: PRESENT };
  const deps: RosterDeps = {
    port: world.port,
    isGM: () => state.gm,
    canManage: () => state.manage,
    presence: () => state.presence,
    gmOnline: () => true,
    userOwns: () => true,
  };
  const slot = (index: number, uuid: string, roomId = facility.id) => ({
    roomId,
    index,
    uuid,
  });
  return {
    ...{ world, character, wolf, stray, hireling, shared, boar, barrack },
    state,
    deps,
    slot,
  };
}

describe("setDefending", () => {
  it("lets the owner keep a creature out of attacks, and back in", async () => {
    // Arrange
    const s = setUp();

    // Act and assert
    expect(
      await setDefending(s.character, s.slot(0, s.wolf.uuid), false, s.deps),
    ).toBe("set");
    expect(s.wolf.getFlag(M, "defends")).toBe(false);
    expect(
      await setDefending(s.character, s.slot(0, s.wolf.uuid), true, s.deps),
    ).toBe("set");
    expect(s.wolf.getFlag(M, "defends")).toBeUndefined();
  });

  it("refuses an owner away and out of touch, or out of commission", async () => {
    // Arrange
    const s = setUp();
    const target = s.slot(0, s.wolf.uuid);

    // Act and assert
    s.state.presence = {
      away: true,
      canCommunicate: false,
      outOfCommission: false,
    };
    expect(await setDefending(s.character, target, false, s.deps)).toBe("away");
    s.state.presence = {
      away: false,
      canCommunicate: true,
      outOfCommission: true,
    };
    expect(await setDefending(s.character, target, false, s.deps)).toBe(
      "out-of-commission",
    );
    expect(s.wolf.getFlag(M, "defends")).toBeUndefined();
  });

  it("lets the GM change it for an owner who is away", async () => {
    const s = setUp();
    s.state.presence = {
      away: true,
      canCommunicate: false,
      outOfCommission: true,
    };
    s.state.gm = true;

    const outcome = await setDefending(
      s.character,
      s.slot(0, s.wolf.uuid),
      false,
      s.deps,
    );

    expect(outcome).toBe("set");
    expect(s.wolf.getFlag(M, "defends")).toBe(false);
  });

  it("refuses users who don't own the character", async () => {
    const s = setUp();
    s.state.manage = false;

    expect(
      await setDefending(s.character, s.slot(0, s.wolf.uuid), false, s.deps),
    ).toBe("forbidden");
    expect(s.wolf.getFlag(M, "defends")).toBeUndefined();
  });

  it("only touches the character's own creature in that Menagerie slot", async () => {
    // Arrange
    const s = setUp();
    const tries = [
      s.slot(1, s.stray.uuid),
      s.slot(2, s.hireling.uuid),
      s.slot(3, s.shared.uuid),
      s.slot(0, s.boar.uuid, s.barrack.id),
      s.slot(1, s.wolf.uuid),
      s.slot(0, s.wolf.uuid, "missing"),
    ];

    // Act
    const outcomes = await Promise.all(
      tries.map((t) => setDefending(s.character, t, false, s.deps)),
    );

    // Assert
    expect(outcomes).toEqual(tries.map(() => "gone"));
    for (const a of [s.stray, s.hireling, s.shared, s.boar, s.wolf])
      expect(a.getFlag(M, "defends")).toBeUndefined();
  });
});

describe("readRoster and defending", () => {
  it("says which of the character's creatures don't defend", async () => {
    // Arrange
    const s = setUp();
    await s.wolf.setFlag(M, "defends", false);
    await s.stray.setFlag(M, "defends", false);

    // Act
    const people = readRoster(s.character, s.deps).people;

    // Assert: the stray isn't the module's, so its flag means nothing
    expect(people.get(s.wolf.uuid)?.defends).toBe(false);
    expect(people.get(s.boar.uuid)?.defends).toBe(true);
    expect(people.get(s.stray.uuid)?.defends).toBe(true);
  });
});
