import { describe, expect, it, vi } from "vitest";
import { answerBenefit } from "../../src/foundry/benefit-answer.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const GM = { id: "gm1", isGM: true };
const PLAYER = { id: "player1", isGM: false };

/** A character that keeps the effects created on it. */
function drinker(world: ReturnType<typeof fakeWorld>, darkvision = 0) {
  const actor = new FakeActor({
    name: "Friend",
    type: "character",
    ownership: { default: 0, player2: 3 },
    system: { attributes: { senses: { ranges: { darkvision } } } },
  });
  const created: object[] = [];
  Object.assign(actor, {
    effects: [],
    createEmbeddedDocuments: vi.fn((_t: string, data: readonly object[]) => {
      created.push(...data);
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn(() => Promise.resolve([])),
  });
  world.documents.set(actor.uuid, actor);
  return { actor, created };
}

async function setup(options: { away?: boolean; onTap?: string[] } = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "pub");
  const bastion = await ensureStorage(world, character);
  await facility.setFlag(M, "drinks", {
    value: options.onTap ?? ["moonlight"],
    turn: 0,
  });
  if (options.away) await bastion.setFlag(M, "presence", { away: true });
  const friend = drinker(world, 30);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm: memoryGmState(),
  };
  const pour = (
    drink: string,
    caller = PLAYER,
    targetUuid = friend.actor.uuid,
  ) =>
    answerBenefit(
      { character, bastion },
      {
        characterUuid: character.uuid,
        action: "pour",
        facilityId: facility.id,
        drink,
        targetUuid,
      },
      caller,
      deps,
    );
  return { world, character, facility, bastion, friend, pour };
}

describe("pouring a drink", () => {
  it("puts the drink's effect on the drinker and tells the table", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const answer = await ctx.pour("moonlight");

    // Assert: darkvision 30 gets 60 more
    expect(answer).toEqual({ ok: true, value: "poured" });
    expect(ctx.friend.created).toEqual([
      expect.objectContaining({
        system: {
          changes: [
            {
              key: "system.attributes.senses.ranges.darkvision",
              type: "add",
              value: 60,
            },
          ],
        },
      }),
    ]);
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.poured",
    );
  });

  it("refuses a drink not on tap, a room that isn't a Pub, or a non-character", async () => {
    // Arrange
    const ctx = await setup();
    const npc = new FakeActor({ name: "Rat", type: "npc" });
    ctx.world.documents.set(npc.uuid, npc);

    // Act
    const offTap = await ctx.pour("burden");
    const notCharacter = await ctx.pour("moonlight", PLAYER, npc.uuid);
    const missing = await ctx.pour("moonlight", PLAYER, "Actor.nobody");
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "smithy" },
    });
    const notPub = await ctx.pour("moonlight");

    // Assert
    expect(offTap).toEqual({ ok: false, code: "off-tap" });
    expect(notCharacter).toEqual({ ok: false, code: "missing" });
    expect(missing).toEqual({ ok: false, code: "missing" });
    expect(notPub).toEqual({ ok: false, code: "missing" });
    expect(ctx.friend.created).toEqual([]);
  });

  it("refuses an owner who is away, but not a GM", async () => {
    // Arrange
    const ctx = await setup({ away: true });

    // Act
    const owner = await ctx.pour("moonlight");
    const gm = await ctx.pour("moonlight", GM);

    // Assert
    expect(owner).toEqual({ ok: false, code: "away" });
    expect(gm.ok).toBe(true);
  });

  it("refuses a malformed request", async () => {
    const ctx = await setup();
    expect(await ctx.pour("ale")).toEqual({ ok: false, code: "malformed" });
  });
});

describe("who may drink", () => {
  it("refuses a character no player owns, unless a GM pours", async () => {
    // Arrange
    const ctx = await setup();
    const kept = drinker(ctx.world);
    Object.assign(kept.actor, { ownership: { default: 0, gm1: 3 } });

    // Act
    const player = await ctx.pour("moonlight", PLAYER, kept.actor.uuid);
    const gm = await ctx.pour("moonlight", GM, kept.actor.uuid);

    // Assert
    expect(player).toEqual({ ok: false, code: "missing" });
    expect(gm.ok).toBe(true);
  });

  it("refuses a second drink the same turn for a Pub with one on tap", async () => {
    // Arrange
    const ctx = await setup({ onTap: ["moonlight"] });

    // Act
    const first = await ctx.pour("moonlight");
    const again = await ctx.pour("moonlight");
    await ctx.facility.setFlag(M, "drinks", { value: ["positive"], turn: 0 });
    const other = await ctx.pour("positive");

    // Assert
    expect([first.ok, again.ok]).toEqual([true, true]);
    expect(other).toEqual({ ok: false, code: "off-tap" });
  });
});
