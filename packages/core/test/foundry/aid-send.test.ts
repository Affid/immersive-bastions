import { describe, expect, it } from "vitest";
import {
  M,
  answer,
  answerFixture,
  choicesOf,
  lastCard,
  openChoice,
  said,
  type AnswerCtx,
} from "./event-answer-fixture.ts";

const slot = (ctx: AnswerCtx, index: number, actorUuid = "Actor.d1") => ({
  facilityId: ctx.facility.id,
  index,
  actorUuid,
});

async function withAid(options: Parameters<typeof answerFixture>[0] = {}) {
  const ctx = await answerFixture(options);
  await openChoice(ctx.bastion, { id: "a", kind: "aid", turn: 4 });
  return ctx;
}

describe("sending defenders for a Request for Aid", () => {
  it("earns the full reward when the dice reach 10, and nobody dies", async () => {
    // Arrange
    const ctx = await withAid();
    ctx.world.rolls.push([6, 5], [3]);

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [slot(ctx, 0), slot(ctx, 1)],
    });

    // Assert
    expect(reply).toEqual(said("sent"));
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 300 });
    expect(ctx.facility.system.defenders).toMatchObject({
      value: ["Actor.d1", "Actor.d1"],
    });
    expect(choicesOf(ctx.bastion)).toEqual({});
    const card = lastCard(ctx.world);
    expect(card.flags[M]).toMatchObject({ card: "event" });
    expect(card.content).toContain(`${M}.events.aid.rolled`);
    expect(card.content).toContain(`${M}.events.aid.solved`);
  });

  it("halves the reward below 10, and one of those sent dies", async () => {
    // Arrange
    const ctx = await withAid({
      defenders: ["Actor.d1", "Actor.d1", "Actor.d1"],
    });
    ctx.world.rolls.push([1, 2], [3]);

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [slot(ctx, 1), slot(ctx, 2)],
    });

    // Assert
    expect(reply).toEqual(said("sent"));
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 150 });
    expect(ctx.facility.system.defenders).toMatchObject({
      value: ["Actor.d1", "Actor.d1"],
    });
    expect(lastCard(ctx.world).content).toContain(`${M}.events.aid.halved`);
    expect(lastCard(ctx.world).content).toContain(`${M}.events.aid.killed`);
  });

  it("rolls d8s with a stocked Armory, which is then used up", async () => {
    // Arrange
    const ctx = await withAid();
    const armory = ctx.character.addItem({
      name: "Armory",
      type: "facility",
      system: {
        type: { value: "special", subtype: "armory" },
        progress: { value: 0, max: null, order: "", paid: false },
        trade: { stock: { stocked: true } },
        disabled: false,
      },
    });
    ctx.world.rolls.push([8, 7], [1]);

    // Act
    await answer(ctx, "a", {
      how: "send",
      picks: [slot(ctx, 0), slot(ctx, 1)],
    });

    // Assert
    expect(lastCard(ctx.world).content).toContain("2d8");
    expect(armory.system.trade).toMatchObject({ stock: { stocked: false } });
    expect(lastCard(ctx.world).content).toContain(`${M}.events.attack.armory`);
  });

  it("sends a guest mercenary, who can die", async () => {
    // Arrange
    const ctx = await withAid({ defenders: [] });
    await ctx.bastion.setFlag(M, "guests", { mercenaries: 2, monster: false });
    ctx.world.rolls.push([2], [2]);

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [],
      mercenaries: 1,
    });

    // Assert
    expect(reply).toEqual(said("sent"));
    expect(ctx.bastion.getFlag(M, "guests")).toEqual({
      mercenaries: 1,
      monster: false,
    });
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 100 });
  });

  it.each([
    ["a slot that isn't there", { index: 5 }],
    ["a slot that holds someone else", { actorUuid: "Actor.other" }],
  ])("refuses %s, changing nothing", async (_label, change) => {
    // Arrange
    const ctx = await withAid();

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [{ ...slot(ctx, 0), ...change }],
    });

    // Assert
    expect(reply).toEqual(said("changed"));
    expect(Object.keys(choicesOf(ctx.bastion))).toEqual(["a"]);
    expect(ctx.world.messages).toEqual([]);
  });

  it("refuses more defenders than the bastion had when the event was rolled", async () => {
    // Arrange: one defender counted at the roll; the room lists two now
    const ctx = await answerFixture();
    await openChoice(ctx.bastion, {
      id: "a",
      kind: "aid",
      turn: 4,
      defenders: 1,
    });

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [slot(ctx, 0), slot(ctx, 1)],
    });

    // Assert
    expect(reply).toEqual(said("changed"));
    expect(ctx.world.messages).toEqual([]);
  });

  it("refuses more mercenaries than the bastion hosts", async () => {
    // Arrange
    const ctx = await withAid();

    // Act
    const reply = await answer(ctx, "a", {
      how: "send",
      picks: [],
      mercenaries: 1,
    });

    // Assert
    expect(reply).toEqual(said("changed"));
  });

  it("refuses a room's slot when the room houses no defenders", async () => {
    // Arrange: defenders listed, but the room's capacity is gone
    const ctx = await withAid();
    await ctx.facility.update({ "system.defenders.max": 0 });

    // Act / Assert
    expect(
      await answer(ctx, "a", { how: "send", picks: [slot(ctx, 0)] }),
    ).toEqual(said("changed"));
  });
});
