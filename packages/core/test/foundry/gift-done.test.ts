import { describe, expect, it, vi } from "vitest";
import { answerGift } from "../../src/foundry/gift-answer.ts";
import { giftDone } from "../../src/foundry/gift-done.ts";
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

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "observatory");
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    turnOf: () => 4,
    journals: {} as never,
    drawImplement: vi.fn(() => Promise.resolve(undefined)),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility: real, bastion, deps };
}

const gifts = (bastion: FakeActor): Record<string, unknown> =>
  (bastion.getFlag(M, "gifts") as Record<string, unknown> | undefined) ?? {};

describe("giftDone", () => {
  it("finds nothing on an even roll, with a card", async () => {
    const ctx = await setup();
    ctx.world.rolls.push([2]);
    await giftDone(ctx.facility, ctx.deps);
    expect(gifts(ctx.bastion)).toEqual({});
    expect(JSON.stringify(ctx.world.messages)).toContain(
      `${M}.rests.gift.card.nothing`,
    );
  });

  it("leaves a choice on an odd roll, its card naming it", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.rolls.push([1]);

    // Act
    await giftDone(ctx.facility, ctx.deps);

    // Assert
    const [choice] = Object.values(gifts(ctx.bastion)) as {
      id: string;
      facilityId: string;
      turn: number;
    }[];
    expect(choice).toMatchObject({ facilityId: ctx.facility.id, turn: 4 });
    expect(ctx.world.messages.at(-1)).toMatchObject({
      flags: { [M]: { card: "gift", giftId: choice?.id } },
    });
  });
});

describe("answerGift", () => {
  async function waiting() {
    const ctx = await setup();
    ctx.world.rolls.push([1]);
    await giftDone(ctx.facility, ctx.deps);
    const [id] = Object.keys(gifts(ctx.bastion));
    const friend = new FakeActor({
      name: "Friend",
      type: "character",
      ownership: { default: 0, player2: 3 },
    });
    ctx.world.actors.push(friend);
    ctx.world.documents.set(friend.uuid, friend);
    const answer = (charm: string, targetUuid: string, caller = OWNER) =>
      answerGift(
        { character: ctx.character, bastion: ctx.bastion },
        {
          characterUuid: ctx.character.uuid,
          choiceId: id ?? "",
          charm: charm as never,
          targetUuid,
        },
        caller,
        { port: ctx.world.port, recipients: () => [], picks: {} },
      );
    return { ...ctx, friend, answer };
  }

  it("gives the picked charm to the picked character, once", async () => {
    // Arrange
    const ctx = await waiting();

    // Act
    const first = await ctx.answer("darkvision", ctx.friend.uuid);
    const again = await ctx.answer("darkvision", ctx.friend.uuid);

    // Assert
    expect(first).toEqual({ ok: true, value: "given" });
    expect(again).toEqual({ ok: false, code: "gone" });
    expect(ctx.friend.items.all.map((i) => i.name)).toEqual([
      `${M}.rests.charm.darkvision.name`,
    ]);
    expect(gifts(ctx.bastion)).toEqual({});
  });

  it("refuses an owner's pick of a character who isn't a player's, but not a GM's", async () => {
    const ctx = await waiting();
    const npc = new FakeActor({ name: "Npc", type: "character" });
    ctx.world.actors.push(npc);
    ctx.world.documents.set(npc.uuid, npc);
    expect(await ctx.answer("heroism", npc.uuid)).toEqual({
      ok: false,
      code: "missing",
    });
    expect(await ctx.answer("heroism", npc.uuid, GM)).toEqual({
      ok: true,
      value: "given",
    });
  });

  it("puts the choice back when the charm can't be given", async () => {
    // Arrange
    const ctx = await waiting();
    const failure = new Error("invalid item");
    ctx.friend.createEmbeddedDocuments = () => Promise.reject(failure);

    // Act
    const answered = ctx.answer("darkvision", ctx.friend.uuid);

    // Assert
    await expect(answered).rejects.toBe(failure);
    expect(Object.keys(gifts(ctx.bastion))).toHaveLength(1);
  });

  it("lets the owner pick themselves", async () => {
    const ctx = await waiting();
    expect(await ctx.answer("vitality", ctx.character.uuid)).toMatchObject({
      ok: true,
    });
  });
});
