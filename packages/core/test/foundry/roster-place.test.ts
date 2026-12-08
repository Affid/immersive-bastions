import { describe, expect, it } from "vitest";
import { PRESENT, type Presence } from "../../src/domain/turn-mode.ts";
import { readRoster, type RosterDeps } from "../../src/foundry/roster.ts";
import {
  freeRooms,
  placeable,
  placeUnplaced,
} from "../../src/foundry/roster-place.ts";
import { characterWithFacility, FakeActor, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

function setUp() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy");
  const actor = (name: string, flags: object) => {
    const made = new FakeActor({ name, type: "npc", flags: { [M]: flags } });
    world.actors.push(made);
    world.documents.set(made.uuid, made);
    return made;
  };
  const own = { ownerUuid: character.uuid };
  const alden = actor("Alden", { ...own, role: "hireling" });
  const loose = actor("Loose", { ...own, role: "hireling" });
  const leaving = actor("Leaving", {
    ...own,
    role: "hireling",
    status: "departed",
  });
  const wolf = actor("Wolf", { ...own, role: "creature", status: "dead" });
  facility.system.hirelings = { value: [alden.uuid], max: 1 };
  const garden = character.addItem({
    name: "Garden",
    type: "facility",
    system: {
      type: { value: "special", subtype: "garden" },
      hirelings: { value: [], max: 2 },
    },
  });
  const warRoom = character.addItem({
    name: "War Room",
    type: "facility",
    system: {
      type: { value: "special", subtype: "warRoom" },
      hirelings: { value: [], max: 10 },
    },
  });
  const state: { gm: boolean; presence: Presence } = {
    gm: false,
    presence: PRESENT,
  };
  const deps: RosterDeps = {
    port: world.port,
    isGM: () => state.gm,
    canManage: () => true,
    presence: () => state.presence,
    gmOnline: () => true,
    userOwns: () => true,
  };
  return {
    world,
    character,
    smithy: facility,
    garden,
    warRoom,
    alden,
    loose,
    leaving,
    wolf,
    state,
    deps,
  };
}

const hirelings = (item: { system: Record<string, unknown> }): unknown =>
  (item.system.hirelings as { value: unknown }).value;

const AWAY = { away: true, canCommunicate: false, outOfCommission: false };

describe("placeUnplaced", () => {
  it("puts a hireling with no facility into one with a free place", async () => {
    // Arrange
    const s = setUp();

    // Act
    const outcome = await placeUnplaced(
      s.character,
      s.loose.uuid,
      s.garden.id,
      s.deps,
    );

    // Assert
    expect(outcome).toBe("moved");
    expect(hirelings(s.garden)).toEqual([s.loose.uuid]);
  });

  it("refuses a full facility and the War Room", async () => {
    const s = setUp();

    const full = await placeUnplaced(
      s.character,
      s.loose.uuid,
      s.smithy.id,
      s.deps,
    );
    const war = await placeUnplaced(
      s.character,
      s.loose.uuid,
      s.warRoom.id,
      s.deps,
    );

    expect([full, war]).toEqual(["full", "fixed"]);
    expect(hirelings(s.smithy)).toEqual([s.alden.uuid]);
    expect(hirelings(s.warRoom)).toEqual([]);
  });

  it("refuses someone placed, leaving, not a hireling, or a facility gone", async () => {
    const s = setUp();
    const place = (uuid: string, roomId = s.garden.id) =>
      placeUnplaced(s.character, uuid, roomId, s.deps);

    const outcomes = [
      await place(s.alden.uuid),
      await place(s.leaving.uuid),
      await place(s.wolf.uuid),
      await place(s.loose.uuid, "nowhere"),
    ];

    expect(outcomes).toEqual(["gone", "gone", "gone", "gone"]);
    expect(hirelings(s.garden)).toEqual([]);
  });

  it("refuses an owner away and out of touch, but not the GM", async () => {
    const s = setUp();
    s.state.presence = AWAY;

    const refused = await placeUnplaced(
      s.character,
      s.loose.uuid,
      s.garden.id,
      s.deps,
    );
    s.state.gm = true;
    const placed = await placeUnplaced(
      s.character,
      s.loose.uuid,
      s.garden.id,
      s.deps,
    );

    expect([refused, placed]).toEqual(["away", "moved"]);
  });
});

describe("placeable and freeRooms", () => {
  it("names the module's hirelings with no facility that can take a place", () => {
    const s = setUp();
    const data = readRoster(s.character, s.deps);

    const able = data.unplaced.filter((uuid) => placeable(data, uuid));

    expect(able).toEqual([s.loose.uuid]);
  });

  it("lists the facilities with a free hireling place, not the War Room", () => {
    const s = setUp();
    const data = readRoster(s.character, s.deps);

    expect(freeRooms(data).map((r) => r.id)).toEqual([s.garden.id]);
  });
});
