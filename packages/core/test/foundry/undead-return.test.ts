import { describe, expect, it, vi } from "vitest";
import { NECROPOLIS } from "../../src/domain/faerun-rooms.ts";
import { applyAttack } from "../../src/foundry/attack.ts";
import { recruitDefenders } from "../../src/foundry/staff.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { buryAndRecord, passReturns } from "../../src/foundry/undead-return.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const ROOM = "necropolis000001";
const ROOM2 = "necropolis000002";
const T = `${M}.faerun.undead`;

/**
 * A character whose first room with defenders is a Necropolis with
 * `undead` of the module's undead defenders, then a Barrack with two.
 */
async function setup(undead = 4) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const necropolis = character.addItem({
    _id: ROOM,
    name: "Necropolis",
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: NECROPOLIS,
      defenders: { value: [], max: 8 },
      disabled: false,
    },
  });
  const barrack = character.addItem({
    name: "Barrack",
    type: "facility",
    system: {
      type: { value: "special", subtype: "barrack" },
      defenders: { value: ["Actor.d1", "Actor.d2"], max: 12 },
      disabled: false,
    },
  });
  const bastion = await ensureStorage(world, character);
  if (undead > 0)
    await recruitDefenders(character, asFacility(necropolis), world.port);
  const value = slots(necropolis).slice(0, undead);
  await necropolis.update({ "system.defenders.value": value });
  const actor = world.actors.find((a) => a.getFlag(M, "role") === "defender");
  if (actor) world.documents.set(actor.uuid, actor);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    onError: vi.fn(),
  };
  return { world, character, necropolis, barrack, bastion, actor, deps };
}

const slots = (item: { system: Record<string, unknown> }): string[] =>
  (item.system.defenders as { value: string[] }).value;

const asFacility = (item: unknown): FacilityItem => item as FacilityItem;

const returns = (bastion: FakeActor): unknown =>
  bastion.getFlag(M, "undeadReturns");

const cards = (world: ReturnType<typeof fakeWorld>): string =>
  JSON.stringify(world.messages);

describe("undead defenders lost in an attack", () => {
  it("are recorded to come back in 14 days, with a line on the card", async () => {
    // Arrange: the random pick takes the first slots, the Necropolis's
    const s = await setup(4);
    s.world.rolls.push([1, 1, 6, 6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(2);
    expect(returns(s.bastion)).toEqual({ [ROOM]: [14, 14] });
    expect(lines).toContain(
      `${T}.lost {"count":"2","facility":"Necropolis","days":"14"}`,
    );
  });

  it("adds to those already coming back", async () => {
    // Arrange
    const s = await setup(4);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [5] });
    s.world.rolls.push([1, 6, 6, 6, 6, 6]);

    // Act
    await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(returns(s.bastion)).toEqual({ [ROOM]: [5, 14] });
  });

  it("leaves out the Barrack's defenders and undead placed by hand", async () => {
    // Arrange: a hand-placed skeleton, then the Barrack's defenders
    const s = await setup(0);
    const skeleton = new FakeActor({
      name: "Skeleton",
      type: "npc",
      flags: { [M]: { ownerUuid: s.character.uuid, role: "defender" } },
    });
    s.world.documents.set(skeleton.uuid, skeleton);
    await s.necropolis.update({ "system.defenders.value": [skeleton.uuid] });
    s.world.rolls.push([1, 1, 1, 6, 6, 6]);

    // Act
    const lines = await applyAttack(s.character, s.bastion, s.world.port);

    // Assert
    expect(slots(s.necropolis)).toEqual([]);
    expect(slots(s.barrack)).toEqual([]);
    expect(returns(s.bastion)).toBeUndefined();
    expect(lines.some((l) => l.startsWith(`${T}.lost`))).toBe(false);
  });

  it("leaves out the undead actor's entries in another kind of room", async () => {
    // Arrange: an undead entry moved into the Barrack, which dies first
    const s = await setup(1);
    const uuid = s.actor?.uuid ?? "";
    await s.necropolis.update({ "system.defenders.value": [] });
    await s.barrack.update({ "system.defenders.value": [uuid] });

    // Act
    await buryAndRecord(
      [{ facility: asFacility(s.barrack), index: 0 }],
      s.bastion,
      s.world.port,
    );

    // Assert
    expect(slots(s.barrack)).toEqual([]);
    expect(returns(s.bastion)).toBeUndefined();
  });

  it("counts one sent for a Request for Aid that dies", async () => {
    // Arrange
    const s = await setup(2);

    // Act
    const lines = await buryAndRecord(
      [{ facility: asFacility(s.necropolis), index: 1 }],
      s.bastion,
      s.world.port,
    );

    // Assert
    expect(slots(s.necropolis)).toHaveLength(1);
    expect(returns(s.bastion)).toEqual({ [ROOM]: [14] });
    expect(lines).toHaveLength(1);
  });

  it("buries nobody when their return can't be recorded", async () => {
    // Arrange: the bastion refuses the record
    const s = await setup(2);
    vi.spyOn(s.bastion, "update").mockRejectedValueOnce(new Error("x"));

    // Act
    const burying = buryAndRecord(
      [{ facility: asFacility(s.necropolis), index: 1 }],
      s.bastion,
      s.world.port,
    );

    // Assert
    await expect(burying).rejects.toThrow("x");
    expect(slots(s.necropolis)).toHaveLength(2);
  });
});

describe("passReturns", () => {
  it("counts the days down", async () => {
    // Arrange
    const s = await setup(2);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [14, 10] });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(returns(s.bastion)).toEqual({ [ROOM]: [7, 3] });
    expect(s.world.messages).toEqual([]);
  });

  it("brings those due back into their room, with a card", async () => {
    // Arrange
    const s = await setup(2);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [7, 3, 14] });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(s.necropolis)).toEqual(Array(4).fill(s.actor?.uuid));
    expect(returns(s.bastion)).toEqual({ [ROOM]: [7] });
    expect(s.world.messages).toHaveLength(1);
    expect(cards(s.world)).toContain(`${T}.back`);
    expect(cards(s.world)).not.toContain(`${T}.gone`);
    expect(s.world.messages[0]).toMatchObject({
      whisper: ["player1", "gm1"],
    });
  });

  it("loses for good those with no free place", async () => {
    // Arrange: seven of eight places taken, three due
    const s = await setup(4);
    const uuid = s.actor?.uuid ?? "";
    await s.necropolis.update({
      "system.defenders.value": Array(7).fill(uuid),
    });
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [1, 1, 2] });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(8);
    expect(returns(s.bastion)).toEqual({});
    expect(cards(s.world)).toContain(
      `${T}.back {&quot;count&quot;:&quot;1&quot;`,
    );
    expect(cards(s.world)).toContain(
      `${T}.gone {&quot;count&quot;:&quot;2&quot;`,
    );
  });

  it("loses them all while the room is shut", async () => {
    // Arrange
    const s = await setup(1);
    await s.necropolis.update({ "system.disabled": true });
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [2] });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(1);
    expect(cards(s.world)).toContain(`${T}.gone`);
    expect(cards(s.world)).not.toContain(`${T}.back`);
  });

  it("makes the undead actor again when it was deleted", async () => {
    // Arrange: no undead actor yet
    const s = await setup(0);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [1] });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    const undead = s.world.actors.find((a) => a.getFlag(M, "role"));
    expect(slots(s.necropolis)).toEqual([undead?.uuid]);
    expect(s.bastion.getFlag(M, "undeadActor")).toBe(undead?.id);
  });

  it("drops a removed room's and malformed records without a card", async () => {
    // Arrange
    const s = await setup(0);
    await s.bastion.setFlag(M, "undeadReturns", {
      otherRoom0000001: [1],
      bad: "x",
    });

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(returns(s.bastion)).toEqual({});
    expect(s.world.messages).toEqual([]);
  });

  it("keeps the undead at a day when they can't take their places", async () => {
    // Arrange: the room refuses the write once
    const s = await setup(2);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [7, 3, 14] });
    const failure = new Error("refused");
    vi.spyOn(s.necropolis, "update").mockRejectedValueOnce(failure);

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(2);
    expect(returns(s.bastion)).toEqual({ [ROOM]: [7, 1, 1] });
    expect(s.deps.onError).toHaveBeenCalledWith(failure);
    expect(s.world.messages).toEqual([]);
  });

  it("brings them back at the next advance after a failed rise", async () => {
    // Arrange
    const s = await setup(2);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [7] });
    vi.spyOn(s.necropolis, "update").mockRejectedValueOnce(new Error("x"));
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Act
    await passReturns(s.character, s.bastion, 1, s.deps);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(3);
    expect(returns(s.bastion)).toEqual({});
    expect(cards(s.world)).toContain(`${T}.back`);
  });

  it("raises the next room's undead when one room fails", async () => {
    // Arrange: a second Necropolis, empty; the first refuses its write
    const s = await setup(2);
    const second = s.character.addItem({
      _id: ROOM2,
      name: "Second Necropolis",
      type: "facility",
      system: {
        type: { value: "special", subtype: "" },
        identifier: NECROPOLIS,
        defenders: { value: [], max: 8 },
        disabled: false,
      },
    });
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [1], [ROOM2]: [1] });
    vi.spyOn(s.necropolis, "update").mockRejectedValueOnce(new Error("x"));

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(second)).toEqual([s.actor?.uuid]);
    expect(returns(s.bastion)).toEqual({ [ROOM]: [1] });
    expect(s.world.messages).toHaveLength(1);
    expect(s.deps.onError).toHaveBeenCalledOnce();
  });

  it("doesn't keep those back in place when their card fails", async () => {
    // Arrange
    const s = await setup(2);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [1] });
    const failure = new Error("no card");
    vi.spyOn(s.world.port, "createChatMessage").mockRejectedValueOnce(failure);

    // Act
    await passReturns(s.character, s.bastion, 7, s.deps);

    // Assert
    expect(slots(s.necropolis)).toHaveLength(3);
    expect(returns(s.bastion)).toEqual({});
    expect(s.deps.onError).toHaveBeenCalledWith(failure);
  });

  it("does nothing for no whole day", async () => {
    // Arrange
    const s = await setup(0);
    await s.bastion.setFlag(M, "undeadReturns", { [ROOM]: [3] });

    // Act
    await passReturns(s.character, s.bastion, 0, s.deps);
    await passReturns(s.character, s.bastion, Number.NaN, s.deps);

    // Assert
    expect(returns(s.bastion)).toEqual({ [ROOM]: [3] });
  });
});
