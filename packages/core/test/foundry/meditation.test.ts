import { describe, expect, it, vi } from "vitest";
import { answerBenefit } from "../../src/foundry/benefit-answer.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { passMeditation } from "../../src/foundry/meditation.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };
const GM = { id: "gm1", isGM: true };

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(
    world,
    "meditationChamber",
  );
  const created: { name?: string; system?: unknown }[] = [];
  Object.assign(character, {
    effects: [],
    createEmbeddedDocuments: vi.fn((type: string, data: readonly object[]) => {
      if (type === "ActiveEffect") created.push(...(data as object[]));
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn(() => Promise.resolve([])),
  });
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm: memoryGmState(),
  };
  const ask = (action: string, caller = PLAYER) =>
    answerBenefit(
      { character, bastion },
      { characterUuid: character.uuid, action, facilityId: facility.id },
      caller,
      deps,
    );
  return { world, character, facility, bastion, created, deps, ask };
}

const meditationOf = (ctx: Awaited<ReturnType<typeof setup>>): unknown =>
  ctx.bastion.getFlag(M, "meditation");

describe("starting and stopping Fortify Self", () => {
  it("starts a meditation, once, and stops it", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const started = await ctx.ask("meditate");
    const again = await ctx.ask("meditate");
    const during = meditationOf(ctx);
    const stopped = await ctx.ask("stop");

    // Assert
    expect(started).toEqual({ ok: true, value: "meditating" });
    expect(again).toEqual({ ok: false, code: "already" });
    expect(during).toEqual({
      facilityId: ctx.facility.id,
      days: 0,
      startedAt: 1000,
    });
    expect(stopped).toEqual({ ok: true, value: "stopped" });
    expect(meditationOf(ctx)).toBeUndefined();
  });

  it("refuses an owner who is away, but not a GM, and a room that isn't a chamber", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    const owner = await ctx.ask("meditate");
    const gm = await ctx.ask("meditate", GM);
    await ctx.ask("stop", GM);
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "smithy" },
    });
    const notChamber = await ctx.ask("meditate", GM);

    // Assert
    expect(owner).toEqual({ ok: false, code: "away" });
    expect(gm.ok).toBe(true);
    expect(notChamber).toEqual({ ok: false, code: "missing" });
  });

  it("refuses to stop what isn't under way", async () => {
    const ctx = await setup();
    expect(await ctx.ask("stop")).toEqual({ ok: false, code: "missing" });
  });
});

describe("the days of a meditation", () => {
  it("counts the days, then gives advantage on two different rolled saves", async () => {
    // Arrange: a 3 twice (Con, rerolled), then a 5 (Wis)
    const ctx = await setup();
    await ctx.ask("meditate");
    ctx.world.rolls.push([3], [3], [5]);

    // Act
    await passMeditation(ctx.character, ctx.bastion, 4, ctx.deps);
    const midway = meditationOf(ctx);
    await passMeditation(ctx.character, ctx.bastion, 3, ctx.deps);

    // Assert
    expect(midway).toMatchObject({ days: 4 });
    expect(meditationOf(ctx)).toBeUndefined();
    expect(ctx.created[0]?.system).toEqual({
      changes: [
        { key: "system.abilities.con.save.roll.mode", type: "add", value: 1 },
        { key: "system.abilities.wis.save.roll.mode", type: "add", value: 1 },
      ],
    });
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.fortified",
    );
  });

  it("is voided when an advance finds the owner away", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.ask("meditate");
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    await passMeditation(ctx.character, ctx.bastion, 2, ctx.deps);

    // Assert
    expect(meditationOf(ctx)).toBeUndefined();
    expect(ctx.created).toEqual([]);
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.voided",
    );
  });

  it("does nothing without a meditation", async () => {
    const ctx = await setup();
    await passMeditation(ctx.character, ctx.bastion, 7, ctx.deps);
    expect(ctx.world.messages).toEqual([]);
  });
});
