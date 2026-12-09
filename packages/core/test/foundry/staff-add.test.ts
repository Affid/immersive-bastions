import { describe, expect, it } from "vitest";
import type { Presence } from "../../src/domain/turn-mode.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { addStaff, type StaffAddDeps } from "../../src/foundry/staff-add.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };
const AWAY: Presence = {
  away: true,
  canCommunicate: false,
  outOfCommission: false,
};

async function setUp() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    hirelings: { value: [], max: 1 },
  });
  const bastion = await ensureStorage(world, character);
  const warRoom = character.addItem({
    name: "War Room",
    type: "facility",
    system: {
      type: { value: "special", subtype: "warRoom" },
      hirelings: { value: [], max: 10 },
    },
  });
  const deps: StaffAddDeps = {
    port: world.port,
    gmState: memoryGmState(),
    userOwns: () => false,
    packAccess: () => "none",
  };
  const owned = { character, bastion };
  return { world, character, bastion, smithy: facility, warRoom, deps, owned };
}

const hirelings = (item: { system: Record<string, unknown> }): string[] =>
  (item.system.hirelings as { value: string[] }).value;

describe("addStaff: Hire", () => {
  it("hires a hireling for a free place, named and owned as auto-staffing does", async () => {
    // Arrange
    const s = await setUp();

    // Act
    const answer = await addStaff(
      s.owned,
      { characterUuid: s.character.uuid, roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );

    // Assert
    expect(answer).toEqual({ ok: true, value: "hired" });
    const hired = s.world.actors.find((a) => a.getFlag(M, "role"));
    expect(hired).toBeInstanceOf(FakeActor);
    expect(hirelings(s.smithy)).toEqual([hired?.uuid]);
    expect(hired?.name).toContain("immersive-bastions.staff.hirelingName");
    expect(hired?.getFlag(M, "ownerUuid")).toBe(s.character.uuid);
    expect(hired?.ownership).toEqual(s.character.ownership);
  });

  it("marks the facility it fills, so the login sweep leaves it alone after", async () => {
    const s = await setUp();

    await addStaff(s.owned, { roomId: s.smithy.id }, PLAYER, s.deps);

    expect(s.smithy.getFlag(M, "staffed")).toBe(true);
  });

  it("counts no more than twelve free places, however many slots the item claims", async () => {
    // Arrange: twelve hirelings, and slots raised by hand
    const s = await setUp();
    const twelve = Array.from({ length: 12 }, (_v, i) => `Actor.h${i}`);
    s.smithy.system.hirelings = { value: twelve, max: 999 };

    // Act
    const answer = await addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    // Assert
    expect(answer).toEqual({ ok: true, value: "full" });
  });

  it("deletes the hireling it made when the facility can't take it", async () => {
    const s = await setUp();
    s.smithy.update = () => Promise.reject(new Error("refused"));

    const asked = addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    await expect(asked).rejects.toThrow("refused");
    const made = s.world.actors.filter((a) => a.getFlag(M, "role"));
    expect(made.map((a) => a.deleted)).toEqual([true]);
  });

  it("keeps the facility's error when the hireling can't be deleted either", async () => {
    // Arrange: the facility refuses, and so does the deletion
    const s = await setUp();
    s.smithy.update = () => Promise.reject(new Error("refused"));
    const create = s.world.port.createActor.bind(s.world.port);
    const port = {
      ...s.world.port,
      createActor: async (data: object) =>
        Object.assign(await create(data), {
          delete: () => Promise.reject(new Error("gone")),
        }),
    };

    // Act
    const asked = addStaff(s.owned, { roomId: s.smithy.id }, GM, {
      ...s.deps,
      port,
    });

    // Assert
    await expect(asked).rejects.toThrow("refused");
  });

  it("refuses a full facility, the War Room and a facility that's gone", async () => {
    const s = await setUp();
    const ask = (roomId: string) =>
      addStaff(s.owned, { roomId }, PLAYER, s.deps);
    await ask(s.smithy.id);

    const answers = [
      await ask(s.smithy.id),
      await ask(s.warRoom.id),
      await ask("nowhere"),
    ];

    expect(answers.map((a) => a.ok && a.value)).toEqual([
      "full",
      "fixed",
      "gone",
    ]);
    expect(hirelings(s.smithy)).toHaveLength(1);
  });

  it("fills only the free places when two hires come at once", async () => {
    const s = await setUp();
    const ask = () => addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    const answers = await Promise.all([ask(), ask()]);

    expect(answers.map((a) => a.ok && a.value).sort()).toEqual([
      "full",
      "hired",
    ]);
    expect(hirelings(s.smithy)).toHaveLength(1);
  });

  it("refuses an owner away and out of touch or out of commission, but not a GM", async () => {
    const s = await setUp();
    await s.bastion.setFlag(M, "presence", AWAY);
    const away = await addStaff(
      s.owned,
      { roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );
    await s.bastion.setFlag(M, "presence", { ...AWAY, away: false });
    await s.deps.gmState.update(s.bastion.id, { outOfCommission: true });
    const out = await addStaff(
      s.owned,
      { roomId: s.smithy.id },
      PLAYER,
      s.deps,
    );
    const gm = await addStaff(s.owned, { roomId: s.smithy.id }, GM, s.deps);

    expect([away, out, gm]).toEqual([
      { ok: true, value: "away" },
      { ok: true, value: "out-of-commission" },
      { ok: true, value: "hired" },
    ]);
  });

  it("refuses a request it can't read", async () => {
    const s = await setUp();

    const answer = await addStaff(s.owned, { roomId: "a.b" }, GM, s.deps);

    expect(answer).toEqual({ ok: false, code: "malformed" });
  });
});

/** An NPC in the world; player1 owns those put in `owned`. */
function npc(
  world: Awaited<ReturnType<typeof setUp>>["world"],
  data: Record<string, unknown> = {},
): FakeActor {
  const actor = new FakeActor({ name: "Cook", type: "npc", ...data });
  world.actors.push(actor);
  world.documents.set(actor.uuid, actor);
  return actor;
}

async function addSetUp() {
  const s = await setUp();
  const seen = new Set<string>();
  const deps: StaffAddDeps = {
    ...s.deps,
    userOwns: (userId, actor) => userId === "gm1" || seen.has(actor.uuid),
    packAccess: (packId) => (packId === "world.npcs" ? "see" : "none"),
  };
  const add = (
    actorUuid: string,
    caller: Caller = PLAYER,
    roomId = s.smithy.id,
  ) => addStaff(s.owned, { roomId, actorUuid }, caller, deps);
  return { ...s, seen, deps, add };
}

const said = (answer: { ok: boolean; value?: unknown }) =>
  answer.ok ? answer.value : answer;

describe("addStaff: Add an NPC from the world", () => {
  it("links an NPC the caller owns, as it is: no flags, ownership left alone", async () => {
    // Arrange
    const s = await addSetUp();
    const cook = npc(s.world, { ownership: { default: 0, player2: 3 } });
    s.seen.add(cook.uuid);

    // Act
    const answer = await s.add(cook.uuid);

    // Assert
    expect(answer).toEqual({ ok: true, value: "added" });
    expect(hirelings(s.smithy)).toEqual([cook.uuid]);
    expect(cook.flags).toEqual({});
    expect(cook.ownership).toEqual({ default: 0, player2: 3 });
    expect(cook.updates).toEqual([]);
  });

  it("refuses an NPC the caller doesn't own, even one they observe, but a GM may add any", async () => {
    const s = await addSetUp();
    const hidden = npc(s.world);

    const player = await s.add(hidden.uuid);
    const gm = await s.add(hidden.uuid, GM);

    expect([said(player), said(gm)]).toEqual(["unseen", "added"]);
  });

  it("refuses an actor that isn't an NPC, or is gone", async () => {
    const s = await addSetUp();
    const hero = npc(s.world, { type: "character" });
    s.seen.add(hero.uuid);

    const answers = [await s.add(hero.uuid), await s.add("Actor.gone", GM)];

    expect(answers.map(said)).toEqual(["not-npc", "gone"]);
    expect(hirelings(s.smithy)).toEqual([]);
  });

  it("gives a player one answer for an actor that's gone or not theirs, whatever its type", async () => {
    // Arrange: someone else's character, which the player can't own
    const s = await addSetUp();
    const theirs = npc(s.world, { type: "character" });

    // Act
    const answers = [await s.add(theirs.uuid), await s.add("Actor.gone")];

    // Assert: nothing tells the two apart
    expect(answers.map(said)).toEqual(["unseen", "unseen"]);
  });

  it("puts one NPC in only one bastion when two characters ask for it at once", async () => {
    // Arrange: another character with a free place
    const s = await addSetUp();
    const cook = npc(s.world);
    const { character: other, facility: theirs } = characterWithFacility(
      s.world,
      "smithy",
      { hirelings: { value: [], max: 1 } },
    );
    const otherBastion = await ensureStorage(s.world, other);
    const owned = { character: other, bastion: otherBastion };

    // Act
    const answers = await Promise.all([
      s.add(cook.uuid, GM),
      addStaff(owned, { roomId: theirs.id, actorUuid: cook.uuid }, GM, s.deps),
    ]);

    // Assert
    expect(answers.map(said).sort()).toEqual(["added", "taken"]);
    expect([...hirelings(s.smithy), ...hirelings(theirs)]).toEqual([cook.uuid]);
  });

  it("refuses an NPC already in a facility of any bastion, or another bastion's staff", async () => {
    // Arrange
    const s = await addSetUp();
    const placed = npc(s.world);
    const { character: other, facility: theirs } = characterWithFacility(
      s.world,
    );
    theirs.system.hirelings = { value: [placed.uuid], max: 1 };
    const theirStaff = npc(s.world, {
      flags: { [M]: { ownerUuid: other.uuid, role: "hireling" } },
    });
    const leaving = npc(s.world, {
      flags: {
        [M]: {
          ownerUuid: s.character.uuid,
          role: "hireling",
          status: "departed",
        },
      },
    });
    const defender = npc(s.world, {
      flags: { [M]: { ownerUuid: s.character.uuid, role: "defender" } },
    });

    // Act
    const answers = [placed, theirStaff, leaving, defender].map((a) =>
      s.add(a.uuid, GM),
    );

    // Assert
    expect((await Promise.all(answers)).map(said)).toEqual([
      "taken",
      "taken",
      "taken",
      "taken",
    ]);
    expect(hirelings(s.smithy)).toEqual([]);
  });

  it("takes back one of the character's own hirelings with no facility", async () => {
    const s = await addSetUp();
    const loose = npc(s.world, {
      flags: { [M]: { ownerUuid: s.character.uuid, role: "hireling" } },
    });
    s.seen.add(loose.uuid);

    const answer = await s.add(loose.uuid);

    expect(said(answer)).toBe("added");
    expect(hirelings(s.smithy)).toEqual([loose.uuid]);
  });

  it("refuses a full facility before it looks at the NPC", async () => {
    const s = await addSetUp();
    const cook = npc(s.world);
    s.seen.add(cook.uuid);
    await s.add(cook.uuid);

    const answer = await s.add(npc(s.world).uuid, GM);

    expect(said(answer)).toBe("full");
  });
});

describe("addStaff: Add an NPC from a compendium", () => {
  /** A compendium NPC, in a pack the player sees unless named otherwise. */
  function packNpc(
    world: Awaited<ReturnType<typeof setUp>>["world"],
    pack = "world.npcs",
    type = "npc",
  ): string {
    const source = new FakeActor({ name: "Guard", type });
    const uuid = `Compendium.${pack}.Actor.${source.id}`;
    world.documents.set(uuid, Object.assign(source, { pack }));
    return uuid;
  }

  it("copies it into the world as the character's hireling, then adds the copy", async () => {
    // Arrange
    const s = await addSetUp();
    const uuid = packNpc(s.world);

    // Act
    const answer = await s.add(uuid);

    // Assert
    expect(said(answer)).toBe("added");
    const copy = s.world.actors.find((a) => a.name === "Guard");
    expect(hirelings(s.smithy)).toEqual([copy?.uuid]);
    expect(copy?.getFlag(M, "ownerUuid")).toBe(s.character.uuid);
    expect(copy?.getFlag(M, "role")).toBe("hireling");
    expect(copy?.ownership).toEqual(s.character.ownership);
  });

  it("refuses a pack the player can't see, but a GM may use any", async () => {
    const s = await addSetUp();
    const uuid = packNpc(s.world, "world.secret");

    const player = await s.add(uuid);
    const gm = await s.add(uuid, GM);

    expect([said(player), said(gm)]).toEqual(["unseen", "added"]);
  });

  it("tells a player nothing about what a pack they can't see holds", async () => {
    const s = await addSetUp();
    const hero = packNpc(s.world, "world.secret", "character");

    const answers = [
      await s.add(hero),
      await s.add("Compendium.world.secret.Actor.gone"),
    ];

    expect(answers.map(said)).toEqual(["unseen", "unseen"]);
  });

  it("deletes the copy it made when the facility can't take it", async () => {
    // Arrange: the facility refuses the update
    const s = await addSetUp();
    const uuid = packNpc(s.world);
    s.smithy.update = () => Promise.reject(new Error("refused"));

    // Act
    const asked = s.add(uuid);

    // Assert
    await expect(asked).rejects.toThrow("refused");
    const copies = s.world.actors.filter((a) => a.name === "Guard");
    expect(copies.map((a) => a.deleted)).toEqual([true]);
  });

  it("refuses a compendium actor that isn't an NPC, or isn't there", async () => {
    const s = await addSetUp();
    const hero = packNpc(s.world, "world.npcs", "character");

    const answers = [
      await s.add(hero),
      await s.add("Compendium.world.npcs.Actor.gone"),
    ];

    expect(answers.map(said)).toEqual(["not-npc", "gone"]);
    expect(s.world.actors.filter((a) => a.name === "Guard")).toEqual([]);
  });

  it("answers gone when the copy can't be made", async () => {
    // Arrange: the port refuses to copy it
    const s = await addSetUp();
    const uuid = packNpc(s.world);
    s.world.hidden.add(uuid);

    // Act
    const answer = await s.add(uuid);

    // Assert
    expect(said(answer)).toBe("gone");
    expect(hirelings(s.smithy)).toEqual([]);
  });
});
