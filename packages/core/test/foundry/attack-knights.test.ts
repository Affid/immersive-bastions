import { describe, expect, it } from "vitest";
import { TOURNAMENT_FIELD } from "../../src/domain/faerun-rooms.ts";
import { applyAttack, knightRooms } from "../../src/foundry/attack.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

const T = "immersive-bastions.events.attack";

/** A Tournament Field made by hand, as the book's item would be. */
function field(
  character: FakeActor,
  name: string,
  knights: readonly string[],
  disabled = false,
) {
  return character.addItem({
    name,
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: TOURNAMENT_FIELD,
      hirelings: { value: [...knights], max: 1 },
      disabled,
    },
  });
}

/** A character with a Barrack of two defenders, and its bastion. */
async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "barrack", {
    defenders: { value: ["Actor.d1", "Actor.d2"], max: 12 },
  });
  const bastion = await ensureStorage(world, character);
  return { world, character, barrack: facility, bastion };
}

/** A War Room with `count` lieutenants. */
function warRoom(character: FakeActor, count: number) {
  return character.addItem({
    name: "War Room",
    type: "facility",
    system: {
      type: { value: "special", subtype: "warRoom" },
      hirelings: {
        value: Array.from({ length: count }, (_, i) => `Actor.l${String(i)}`),
        max: 10,
      },
      disabled: false,
    },
  });
}

const all = (character: FakeActor): FacilityItem[] =>
  character.items.all.map((i) => i as unknown as FacilityItem);

describe("knightRooms", () => {
  it("counts each Tournament Field with its knight that isn't shut", async () => {
    // Arrange
    const { character } = await setup();
    field(character, "Lists", ["Actor.k1"]);
    field(character, "Second Lists", ["Actor.k2"]);
    field(character, "Empty Lists", []);
    field(character, "Shut Lists", ["Actor.k3"], true);

    // Act
    const rooms = knightRooms(all(character));

    // Assert
    expect(rooms.map((r) => r.name)).toEqual(["Lists", "Second Lists"]);
  });

  it("ignores another room's hirelings and a borrowed subtype's", async () => {
    // Arrange: a Smithy with a hireling, and a War Room named like the field
    const { character } = await setup();
    character.addItem({
      name: "Smithy",
      type: "facility",
      system: {
        type: { value: "special", subtype: "smithy" },
        identifier: TOURNAMENT_FIELD,
        hirelings: { value: ["Actor.h"], max: 2 },
        disabled: false,
      },
    });

    // Act
    const rooms = knightRooms(all(character));

    // Assert
    expect(rooms).toEqual([]);
  });
});

describe("applyAttack with a Tournament Field's knight", () => {
  it("rolls a die fewer and names the knight's room on the card", async () => {
    // Arrange
    const s = await setup();
    field(s.character, "The Lists", ["Actor.k1"]);
    s.world.rolls.push([6, 6, 6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(lines).toContain(`${T}.knight {"facility":"The Lists"}`);
    expect(lines).toContain(
      `${T}.rolled {"dice":"5d6","rolls":"6, 6, 6, 6, 6"}`,
    );
  });

  it("takes a die for each knight, with the War Room's lieutenants", async () => {
    // Arrange: two fields and a War Room with one lieutenant
    const s = await setup();
    field(s.character, "North Lists", ["Actor.k1"]);
    field(s.character, "South Lists", ["Actor.k2"]);
    s.character.addItem({
      name: "War Room",
      type: "facility",
      system: {
        type: { value: "special", subtype: "warRoom" },
        hirelings: { value: ["Actor.l1"], max: 10 },
        disabled: false,
      },
    });
    s.world.rolls.push([6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(lines.filter((l) => l.startsWith(`${T}.knight`))).toHaveLength(2);
    expect(lines.join("\n")).toContain('"dice":"3d6"');
  });

  it("rolls all six dice when the field has no knight or is shut", async () => {
    // Arrange
    const s = await setup();
    field(s.character, "Empty Lists", []);
    field(s.character, "Shut Lists", ["Actor.k1"], true);
    s.world.rolls.push([6, 6, 6, 6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(lines.join("\n")).toContain('"dice":"6d6"');
    expect(lines.some((l) => l.startsWith(`${T}.knight`))).toBe(false);
  });

  it("names no knight when the walls and lieutenants left no die", async () => {
    // Arrange: 6 dice, 2 off for the walls, 4 for the lieutenants
    const s = await setup();
    field(s.character, "The Lists", ["Actor.k1"]);
    warRoom(s.character, 4);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port, true);

    // Assert
    expect(lines.some((l) => l.startsWith(`${T}.knight`))).toBe(false);
    expect(lines.join("\n")).toContain('"dice":"0d6"');
  });

  it("names only the knights who took a die off", async () => {
    // Arrange: one die left after the walls and three lieutenants
    const s = await setup();
    field(s.character, "North Lists", ["Actor.k1"]);
    field(s.character, "South Lists", ["Actor.k2"]);
    warRoom(s.character, 3);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port, true);

    // Assert
    expect(lines.filter((l) => l.startsWith(`${T}.knight`))).toEqual([
      `${T}.knight {"facility":"North Lists"}`,
    ]);
    expect(lines.join("\n")).toContain('"dice":"0d6"');
  });

  it("names the knight when a friendly monster takes the attack", async () => {
    // Arrange
    const s = await setup();
    field(s.character, "The Lists", ["Actor.k1"]);
    await s.bastion.setFlag("immersive-bastions", "guests", {
      mercenaries: 0,
      monster: true,
    });
    s.world.rolls.push([1, 1, 1, 1, 1]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(lines).toContain(`${T}.knight {"facility":"The Lists"}`);
    expect(lines).toContain(`${T}.monster`);
  });
});
