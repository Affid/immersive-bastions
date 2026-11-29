import { describe, expect, it, vi } from "vitest";
import { restItemOf } from "../../src/foundry/rest-items.ts";
import {
  answerTheater,
  closeDueTheater,
  theaterDone,
} from "../../src/foundry/theater-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const OWNER = { id: "player1", isGM: false };
const GM = { id: "gm1", isGM: true };

async function setup(level = 13) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "theater");
  character.system.details = { level };
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const friend = new FakeActor({
    name: "Friend",
    type: "character",
    ownership: { default: 0, player2: 3 },
  });
  world.actors.push(friend);
  world.documents.set(friend.uuid, friend);
  let turn = 3;
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    turnOf: () => turn,
    journals: {} as never,
    drawImplement: vi.fn(() => Promise.resolve(undefined)),
  };
  const real = facility as unknown as FacilityItem;
  await theaterDone(real, deps);
  const waiting = () =>
    (bastion.getFlag(M, "theater") as
      Record<string, { id: string }> | undefined) ?? {};
  const [id] = Object.keys(waiting());
  const answer = (
    contributors: readonly string[],
    successes: number,
    caller = OWNER,
  ) =>
    answerTheater(
      { character, bastion },
      {
        characterUuid: character.uuid,
        choiceId: id ?? "",
        contributors,
        successes,
      },
      caller,
      { port: world.port, recipients: () => [] },
    );
  return {
    world,
    character,
    friend,
    bastion,
    deps,
    waiting,
    answer,
    nextTurn: () => {
      turn += 1;
    },
  };
}

const dice = (actor: FakeActor) =>
  actor.items.all.map((i) => restItemOf(i)).filter(Boolean);

describe("theaterDone", () => {
  it("leaves a choice with a card naming it", async () => {
    const ctx = await setup();
    const [choice] = Object.values(ctx.waiting());
    expect(choice).toMatchObject({ turn: 3 });
    expect(ctx.world.messages.at(-1)).toMatchObject({
      flags: { [M]: { card: "theater", theaterId: choice?.id } },
    });
  });
});

describe("answerTheater", () => {
  it("gives the owner and each contributor a die when more succeed than fail", async () => {
    // Act
    const ctx = await setup(13);
    const first = await ctx.answer([ctx.friend.uuid, ctx.character.uuid], 2);
    const again = await ctx.answer([ctx.friend.uuid], 1);

    // Assert
    expect(first).toEqual({ ok: true, value: "performed" });
    expect(again).toEqual({ ok: false, code: "gone" });
    expect(dice(ctx.character)).toEqual([{ kind: "theaterDie", faces: 8 }]);
    expect(dice(ctx.friend)).toEqual([{ kind: "theaterDie", faces: 8 }]);
    expect(ctx.waiting()).toEqual({});
  });

  it("puts the choice back when a die can't be given", async () => {
    const ctx = await setup();
    const failure = new Error("no die");
    ctx.friend.createEmbeddedDocuments = () => Promise.reject(failure);
    await expect(ctx.answer([ctx.friend.uuid], 1)).rejects.toBe(failure);
    expect(Object.keys(ctx.waiting())).toHaveLength(1);
  });

  it("gives the owner a die even when not contributing", async () => {
    const ctx = await setup(5);
    await ctx.answer([ctx.friend.uuid], 1);
    expect(dice(ctx.character)).toEqual([{ kind: "theaterDie", faces: 6 }]);
  });

  it("gives nothing when as many fail as succeed, and ends the choice", async () => {
    const ctx = await setup();
    expect(await ctx.answer([ctx.friend.uuid, ctx.character.uuid], 1)).toEqual({
      ok: true,
      value: "performed",
    });
    expect(dice(ctx.character)).toEqual([]);
    expect(ctx.waiting()).toEqual({});
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      `${M}.rests.theater.card.flop`,
    );
  });

  it("refuses an owner's contributor who isn't a player's character, but not a GM's", async () => {
    const ctx = await setup();
    const npc = new FakeActor({ name: "Npc", type: "character" });
    ctx.world.actors.push(npc);
    ctx.world.documents.set(npc.uuid, npc);
    expect(await ctx.answer([npc.uuid], 1)).toEqual({
      ok: false,
      code: "missing",
    });
    expect(await ctx.answer([npc.uuid], 1, GM)).toMatchObject({ ok: true });
  });
});

describe("closeDueTheater", () => {
  it("lets a choice of an earlier turn lapse, with a card", async () => {
    const ctx = await setup();
    await closeDueTheater(ctx.character, ctx.deps);
    expect(Object.keys(ctx.waiting())).toHaveLength(1);
    ctx.nextTurn();
    await closeDueTheater(ctx.character, ctx.deps);
    expect(ctx.waiting()).toEqual({});
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      `${M}.rests.theater.card.lapsed`,
    );
  });
});
