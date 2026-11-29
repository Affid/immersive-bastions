import { describe, expect, it } from "vitest";
import { refused } from "../../src/foundry/gm-request.ts";
import {
  GM,
  M,
  answer,
  answerFixture,
  choicesOf,
  lastCard,
  openChoice,
  openEntry,
  said,
} from "./event-answer-fixture.ts";

describe("answering an event choice: decline and take", () => {
  it("declines an opportunity: its entry is declined and nothing is paid", async () => {
    // Arrange
    const ctx = await answerFixture();
    await openEntry(ctx.bastion, "e1", "event");
    await openChoice(ctx.bastion, {
      id: "o",
      kind: "opportunity",
      turn: 4,
      ledgerId: "e1",
    });

    // Act
    const reply = await answer(ctx, "o", { how: "decline" });

    // Assert
    expect(reply).toEqual(said("declined"));
    expect(ctx.bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "declined",
    });
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(lastCard(ctx.world).content).toContain(
      `${M}.events.decline.opportunity`,
    );
  });

  it("refuses a bribe: the hireling is arrested and the room shut", async () => {
    // Arrange
    const ctx = await answerFixture();
    await openEntry(ctx.bastion, "e2", "bribe", ctx.facility.id);
    await openChoice(ctx.bastion, {
      id: "b",
      kind: "bribe",
      turn: 4,
      ledgerId: "e2",
      facilityId: ctx.facility.id,
    });

    // Act
    const reply = await answer(ctx, "b", { how: "decline" });

    // Assert
    expect(reply).toEqual(said("declined"));
    expect(ctx.facility.system.disabled).toBe(true);
    expect(lastCard(ctx.world).content).toContain(
      `${M}.events.decline.bribeShut`,
    );
  });

  it("leaves a discovery behind", async () => {
    // Arrange
    const ctx = await answerFixture();
    await openChoice(ctx.bastion, { id: "d", kind: "discovery", turn: 1 });

    // Act
    const reply = await answer(ctx, "d", { how: "decline" });

    // Assert
    expect(reply).toEqual(said("declined"));
    expect(choicesOf(ctx.bastion)).toEqual({});
  });

  it("takes the event picked with Inner Peace", async () => {
    // Arrange
    const ctx = await answerFixture();
    await openChoice(ctx.bastion, {
      id: "p",
      kind: "peace",
      turn: 4,
      events: ["attack", "friendly-visitors"],
    });
    ctx.world.rolls.push([4]);

    // Act
    const reply = await answer(ctx, "p", { how: "take", pick: 1 });

    // Assert
    expect(reply).toEqual(said("chosen"));
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 400 });
    expect(lastCard(ctx.world).flags[M]).toMatchObject({
      event: "friendly-visitors",
    });
  });

  it("refuses an answer the choice doesn't take", async () => {
    // Arrange
    const ctx = await answerFixture();
    await openChoice(ctx.bastion, {
      id: "p",
      kind: "peace",
      turn: 4,
      events: ["attack", "treasure"],
    });

    // Act / Assert
    expect(await answer(ctx, "p", { how: "decline" })).toEqual(
      said("wrong-answer"),
    );
    expect(Object.keys(choicesOf(ctx.bastion))).toEqual(["p"]);
  });

  it("says a choice that is gone is gone, whatever its name", async () => {
    const ctx = await answerFixture();

    expect(await answer(ctx, "nothing", { how: "decline" })).toEqual(
      said("gone"),
    );
    expect(await answer(ctx, "constructor", { how: "decline" })).toEqual(
      said("gone"),
    );
  });

  it("refuses a request it can't read", async () => {
    const ctx = await answerFixture();

    expect(await answer(ctx, "a b", { how: "decline" })).toEqual(
      refused("malformed"),
    );
    expect(await answer(ctx, "a", { how: "shout" })).toEqual(
      refused("malformed"),
    );
  });
});

describe("who may answer", () => {
  it("refuses an owner who is away and out of touch; a GM answers for them", async () => {
    // Arrange
    const ctx = await answerFixture({
      presence: { away: true, canCommunicate: false, outOfCommission: false },
    });
    await openChoice(ctx.bastion, { id: "a", kind: "aid", turn: 4 });

    // Act
    const player = await answer(ctx, "a", { how: "decline" });
    const gm = await answer(ctx, "a", { how: "decline" }, GM);

    // Assert
    expect(player).toEqual(said("away"));
    expect(gm).toEqual(said("declined"));
  });

  it("lets an owner in touch by magic answer", async () => {
    // Arrange
    const ctx = await answerFixture({
      presence: { away: true, canCommunicate: true, outOfCommission: false },
    });
    await openChoice(ctx.bastion, { id: "a", kind: "aid", turn: 4 });

    // Act / Assert
    expect(await answer(ctx, "a", { how: "decline" })).toEqual(
      said("declined"),
    );
  });

  it("refuses an owner out of commission", async () => {
    // Arrange
    const ctx = await answerFixture({
      presence: { away: false, canCommunicate: false, outOfCommission: true },
    });
    await openChoice(ctx.bastion, { id: "a", kind: "aid", turn: 4 });

    // Act / Assert
    expect(await answer(ctx, "a", { how: "decline" })).toEqual(
      said("out-of-commission"),
    );
  });
});
