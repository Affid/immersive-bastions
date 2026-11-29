import { describe, expect, it } from "vitest";
import { createEntry, transition } from "../../src/domain/ledger.ts";
import { eventSettled } from "../../src/foundry/event-settled.ts";
import {
  M,
  answerFixture,
  choicesOf,
  lastCard,
  openChoice,
  type AnswerCtx,
} from "./event-answer-fixture.ts";

async function settled(
  ctx: AnswerCtx,
  source: "event" | "bribe",
  to: "paid" | "waived" | "awaiting",
): Promise<void> {
  const open = createEntry({
    id: "e1",
    facilityId: source === "bribe" ? ctx.facility.id : "",
    source,
    amountGp: 500,
    status: "awaiting",
    createdAt: 0,
  });
  const entry = to === "awaiting" ? open : transition(open, to, 5);
  await ctx.bastion.setFlag(M, "ledger.e1", entry);
}

describe("eventSettled", () => {
  it.each(["paid", "waived"] as const)(
    "rolls again once an opportunity is %s, rerolling the opportunity itself",
    async (to) => {
      // Arrange
      const ctx = await answerFixture();
      await settled(ctx, "event", to);
      await openChoice(ctx.bastion, {
        id: "o",
        kind: "opportunity",
        turn: 4,
        ledgerId: "e1",
      });
      ctx.world.rolls.push([60], [10]);

      // Act
      await eventSettled(ctx.character, "e1", ctx.deps);

      // Assert
      expect(choicesOf(ctx.bastion)).toEqual({});
      expect(lastCard(ctx.world).flags[M]).toMatchObject({
        card: "event",
        event: "all-is-well",
      });
    },
  );

  it("tells the GM when the new roll fails, and passes the error on", async () => {
    // Arrange: the table can't be read, nor the module's own d100
    const ctx = await answerFixture();
    await settled(ctx, "event", "paid");
    await openChoice(ctx.bastion, {
      id: "o",
      kind: "opportunity",
      turn: 4,
      ledgerId: "e1",
    });
    const failure = new Error("no dice");
    const deps = {
      ...ctx.deps,
      port: { ...ctx.deps.port, roll: () => Promise.reject(failure) },
    };

    // Act / Assert
    await expect(eventSettled(ctx.character, "e1", deps)).rejects.toBe(failure);
    expect(ctx.world.notices.at(-1)).toEqual({
      level: "error",
      message: `${M}.events.opportunity.rerollFailed`,
    });
  });

  it("keeps the hireling once a bribe is paid: the choice ends, nothing is rolled", async () => {
    // Arrange
    const ctx = await answerFixture();
    await settled(ctx, "bribe", "paid");
    await openChoice(ctx.bastion, {
      id: "b",
      kind: "bribe",
      turn: 4,
      ledgerId: "e1",
      facilityId: ctx.facility.id,
    });

    // Act
    await eventSettled(ctx.character, "e1", ctx.deps);

    // Assert
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(ctx.world.messages).toEqual([]);
    expect(ctx.facility.system.disabled).toBe(false);
  });

  it("does nothing for an entry still open, or one no choice names", async () => {
    // Arrange
    const ctx = await answerFixture();
    await settled(ctx, "event", "awaiting");
    await openChoice(ctx.bastion, {
      id: "o",
      kind: "opportunity",
      turn: 4,
      ledgerId: "e1",
    });

    // Act
    await eventSettled(ctx.character, "e1", ctx.deps);
    await eventSettled(ctx.character, "other", ctx.deps);

    // Assert
    expect(Object.keys(choicesOf(ctx.bastion))).toEqual(["o"]);
    expect(ctx.world.messages).toEqual([]);
  });
});
