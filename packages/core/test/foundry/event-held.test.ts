import { describe, expect, it, vi } from "vitest";
import { rollBastionEvent } from "../../src/foundry/bastion-events.ts";
import { closeDueChoices } from "../../src/foundry/event-close.ts";
import { eventSettled } from "../../src/foundry/event-settled.ts";
import { createEntry, transition } from "../../src/domain/ledger.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  answer,
  answerFixture,
  choicesOf,
  GM,
  lastCard,
  M,
  openChoice,
  PLAYER,
  said,
  type AnswerCtx,
} from "./event-answer-fixture.ts";

/**
 * "Confirm event effects" (docs/PLAN-EVENT-CONFIRM.md): an event that
 * changes the bastion waits for a GM's Apply or Dismiss.
 */
async function held() {
  const ctx = await answerFixture();
  const onAttack = vi.fn(() => Promise.resolve());
  const deps = {
    ...ctx.deps,
    settings: () => ({ ...DEFAULT_SETTINGS, eventTable: "" }),
    gmIds: () => ["gm1", "gm2"],
    onAttack,
  };
  return { ...ctx, deps, onAttack };
}

type Held = Awaited<ReturnType<typeof held>>;

const defendersOf = (ctx: AnswerCtx) =>
  (ctx.facility.system.defenders as { value?: unknown[] } | undefined)?.value ??
  [];

const heldChoice = (ctx: AnswerCtx) =>
  Object.values(choicesOf(ctx.bastion))[0] as
    { id: string; kind: string; event: string; turn: number } | undefined;

const card = (world: Held["world"]) =>
  lastCard(world) as ReturnType<typeof lastCard> & { whisper?: string[] };

/** An Attack (d100 of 53), every attack die a 1. */
async function heldAttack(ctx: Held) {
  ctx.world.rolls.push([53]);
  return rollBastionEvent(ctx.character, ctx.deps);
}

describe("holding an event for a GM", () => {
  it("holds an Attack: nobody dies, and only the GMs get its card", async () => {
    // Arrange
    const ctx = await held();

    // Act
    const kind = await heldAttack(ctx);

    // Assert
    expect(kind).toBe("attack");
    expect(defendersOf(ctx)).toHaveLength(2);
    expect(heldChoice(ctx)).toMatchObject({
      kind: "held",
      event: "attack",
      turn: 4,
    });
    expect(card(ctx.world).whisper).toEqual(["gm1", "gm2"]);
    expect(card(ctx.world).flags[M]).toMatchObject({
      card: "held",
      event: "attack",
      choiceId: heldChoice(ctx)?.id,
    });
    expect(ctx.onAttack).not.toHaveBeenCalled();
  });

  it("holds Treasure: nothing lands in storage", async () => {
    // Arrange
    const ctx = await held();
    ctx.world.rolls.push([99], [10]);
    const items = ctx.bastion.items.all.length;

    // Act
    await rollBastionEvent(ctx.character, ctx.deps);

    // Assert
    expect(heldChoice(ctx)?.event).toBe("treasure");
    expect(ctx.bastion.items.all.length).toBe(items);
  });

  it("never holds All is well or an event that asks the owner", async () => {
    // Arrange
    const ctx = await held();
    ctx.world.rolls.push([10], [57], [3]);

    // Act
    await rollBastionEvent(ctx.character, ctx.deps);
    await rollBastionEvent(ctx.character, ctx.deps);

    // Assert: the bribe is an owner's choice, posted for everyone
    const kinds = Object.values(choicesOf(ctx.bastion)).map(
      (c) => (c as { kind: string }).kind,
    );
    expect(kinds).toEqual(["bribe"]);
    expect(card(ctx.world).whisper).toBeUndefined();
  });

  it("applies at once with the setting off", async () => {
    // Arrange
    const ctx = await held();
    const deps = {
      ...ctx.deps,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        eventTable: "",
        confirmEvents: false,
      }),
    };
    ctx.world.rolls.push([53], [1, 1, 1, 1, 1, 1]);

    // Act
    await rollBastionEvent(ctx.character, deps);

    // Assert
    expect(defendersOf(ctx)).toHaveLength(0);
    expect(choicesOf(ctx.bastion)).toEqual({});
  });

  it("applies at once when the bastion has as many open choices as it may", async () => {
    // Arrange
    const ctx = await held();
    for (let i = 0; i < 20; i += 1)
      await openChoice(ctx.bastion, {
        id: `c${String(i)}`,
        kind: "discovery",
        turn: 1,
      });
    ctx.world.rolls.push([53], [1, 1, 1, 1, 1, 1]);

    // Act
    await rollBastionEvent(ctx.character, ctx.deps);

    // Assert
    expect(defendersOf(ctx)).toHaveLength(0);
  });

  it("draws from the table for the GMs only while events are held", async () => {
    // Arrange
    const ctx = await held();
    const draw = vi.fn(() =>
      Promise.resolve({ roll: { total: 5 }, results: [{ id: "x" }] }),
    );
    ctx.world.documents.set("RollTable.t", { documentName: "RollTable", draw });
    const table = (confirmEvents: boolean) => ({
      ...ctx.deps,
      settings: () => ({
        ...DEFAULT_SETTINGS,
        eventTable: "RollTable.t",
        confirmEvents,
      }),
    });
    ctx.world.rolls.push([10], [10]);

    // Act
    await rollBastionEvent(ctx.character, table(true));
    await rollBastionEvent(ctx.character, table(false));

    // Assert
    expect(draw.mock.calls).toEqual([
      [{ displayChat: true, messageMode: "gm" }],
      [{ displayChat: true }],
    ]);
  });
});

describe("a GM's Apply and Dismiss", () => {
  it("applies a held Attack: its card for everyone, and the casters leave", async () => {
    // Arrange
    const ctx = await held();
    await heldAttack(ctx);
    const id = heldChoice(ctx)?.id ?? "";
    ctx.world.rolls.push([1, 1, 1, 1, 1, 1]);

    // Act
    const reply = await answer(ctx, id, { how: "apply" }, GM);

    // Assert
    expect(reply).toEqual(said("applied"));
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(defendersOf(ctx)).toHaveLength(0);
    expect(card(ctx.world).whisper).toBeUndefined();
    expect(card(ctx.world).flags[M]).toMatchObject({
      card: "event",
      event: "attack",
    });
    expect(ctx.onAttack).toHaveBeenCalledOnce();
  });

  it("stamps the applied card with the turn the event was rolled in", async () => {
    // Arrange: held during one turn, applied by a GM in a later one
    const ctx = await held();
    await heldAttack(ctx);
    const choice = heldChoice(ctx);
    ctx.world.rolls.push([1, 1, 1, 1, 1, 1]);
    const later = { ...ctx, deps: { ...ctx.deps, turnOf: () => 9 } };

    // Act
    await answer(later, choice?.id ?? "", { how: "apply" }, GM);

    // Assert
    expect(choice?.turn).not.toBe(9);
    expect(card(ctx.world).flags[M]?.turn).toBe(choice?.turn);
  });

  it("applies once: a second Apply finds it gone", async () => {
    // Arrange
    const ctx = await held();
    await heldAttack(ctx);
    const id = heldChoice(ctx)?.id ?? "";
    ctx.world.rolls.push([1, 6, 6, 6, 6, 6]);

    // Act
    await answer(ctx, id, { how: "apply" }, GM);
    const again = await answer(ctx, id, { how: "apply" }, GM);

    // Assert
    expect(again).toEqual(said("gone"));
    expect(defendersOf(ctx)).toHaveLength(1);
  });

  it("dismisses a held event: nothing happens, and only the GMs are told", async () => {
    // Arrange
    const ctx = await held();
    await heldAttack(ctx);
    const id = heldChoice(ctx)?.id ?? "";

    // Act
    const reply = await answer(ctx, id, { how: "decline" }, GM);

    // Assert
    expect(reply).toEqual(said("dismissed"));
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(defendersOf(ctx)).toHaveLength(2);
    expect(card(ctx.world).whisper).toEqual(["gm1", "gm2"]);
    expect(card(ctx.world).flags[M]).toMatchObject({ card: "dismissed" });
  });

  it("tells the GM when a held event fails to apply, its choice already gone", async () => {
    // Arrange: the attack applies, then sending the casters away fails
    const ctx = await held();
    await heldAttack(ctx);
    const id = heldChoice(ctx)?.id ?? "";
    const failure = new Error("boom");
    const deps = { ...ctx.deps, onAttack: () => Promise.reject(failure) };

    // Act
    const applying = answer({ ...ctx, deps }, id, { how: "apply" }, GM);

    // Assert: never applied twice, and the GM knows to finish by hand
    await expect(applying).rejects.toBe(failure);
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(ctx.world.notices).toEqual([
      {
        level: "error",
        message: `${M}.events.held.applyFailed {"event":"${M}.events.names.attack"}`,
      },
    ]);
  });

  it("holds the event an opportunity's reroll brings", async () => {
    // Arrange: an opportunity paid; the reroll is an Attack
    const ctx = await held();
    const entry = createEntry({
      id: "e1",
      facilityId: "",
      source: "event",
      amountGp: 500,
      status: "awaiting",
      createdAt: 0,
    });
    await ctx.bastion.setFlag(M, "ledger.e1", transition(entry, "paid", 5));
    await openChoice(ctx.bastion, {
      id: "o",
      kind: "opportunity",
      turn: 4,
      ledgerId: "e1",
    });
    ctx.world.rolls.push([53]);

    // Act
    await eventSettled(ctx.character, "e1", ctx.deps);

    // Assert
    expect(heldChoice(ctx)).toMatchObject({ kind: "held", event: "attack" });
    expect(defendersOf(ctx)).toHaveLength(2);
  });

  it("refuses an owner's Apply or Dismiss", async () => {
    // Arrange
    const ctx = await held();
    await heldAttack(ctx);
    const id = heldChoice(ctx)?.id ?? "";

    // Act
    const applied = await answer(ctx, id, { how: "apply" }, PLAYER);
    const dismissed = await answer(ctx, id, { how: "decline" }, PLAYER);

    // Assert
    expect(applied).toEqual({ ok: false, code: "forbidden" });
    expect(dismissed).toEqual({ ok: false, code: "forbidden" });
    expect(heldChoice(ctx)?.id).toBe(id);
  });

  it("refuses Apply on a choice that isn't held", async () => {
    // Arrange
    const ctx = await held();
    await openChoice(ctx.bastion, { id: "a", kind: "aid", turn: 4 });

    // Act / Assert
    expect(await answer(ctx, "a", { how: "apply" }, GM)).toEqual(
      said("wrong-answer"),
    );
  });

  it("holds the event the owner picks with Inner Peace", async () => {
    // Arrange
    const ctx = await held();
    await openChoice(ctx.bastion, {
      id: "p",
      kind: "peace",
      turn: 4,
      events: ["all-is-well", "attack"],
    });

    // Act
    await answer(ctx, "p", { how: "take", pick: 1 });

    // Assert
    expect(defendersOf(ctx)).toHaveLength(2);
    expect(heldChoice(ctx)).toMatchObject({ kind: "held", event: "attack" });
  });
});

describe("a held event at its deadline", () => {
  it("applies when the next turn ends, and says so to everyone", async () => {
    // Arrange: held in turn 4, turn 5 is ending
    const ctx = await held();
    await openChoice(ctx.bastion, {
      id: "h",
      kind: "held",
      turn: 4,
      event: "friendly-visitors",
    });
    ctx.world.rolls.push([3]);
    const gp = ctx.bastion.system.currency?.gp ?? 0;
    const lapsed = ctx.world.messages.length;

    // Act
    await closeDueChoices(ctx.character, { ...ctx.deps, turnOf: () => 5 });

    // Assert
    expect(choicesOf(ctx.bastion)).toEqual({});
    expect(ctx.bastion.system.currency?.gp).toBe(gp + 300);
    const [lapse, event] = ctx.world.messages.slice(lapsed) as {
      flags: Record<string, Record<string, unknown>>;
      whisper?: string[];
    }[];
    expect(lapse?.flags[M]).toMatchObject({ card: "lapse" });
    expect(lapse?.whisper).toBeUndefined();
    expect(event?.flags[M]).toMatchObject({
      card: "event",
      event: "friendly-visitors",
    });
  });

  it("waits through the turn it was held in", async () => {
    // Arrange
    const ctx = await held();
    await openChoice(ctx.bastion, {
      id: "h",
      kind: "held",
      turn: 4,
      event: "attack",
    });

    // Act
    await closeDueChoices(ctx.character, ctx.deps);

    // Assert
    expect(heldChoice(ctx)?.id).toBe("h");
  });
});

describe("an event held during a run", () => {
  /** A run that takes the held event's card for later, as the runner does. */
  function inRun(ctx: Held) {
    const posts: (() => Promise<void>)[] = [];
    const runHold = vi.fn(
      (_uuid: string, _kind: string, post: () => Promise<void>) => {
        posts.push(post);
        return true;
      },
    );
    return { deps: { ...ctx.deps, runHold }, runHold, posts };
  }

  const heldCards = (world: Held["world"]) =>
    world.messages.filter(
      (m) =>
        (m as { flags?: Record<string, Record<string, unknown>> }).flags?.[M]
          ?.card === "held",
    );

  it("waits as a choice, its card left to the run", async () => {
    // Arrange
    const ctx = await held();
    const run = inRun(ctx);
    ctx.world.rolls.push([53]);

    // Act
    await rollBastionEvent(ctx.character, run.deps);

    // Assert
    expect(heldChoice(ctx)).toMatchObject({ kind: "held", event: "attack" });
    expect(run.runHold).toHaveBeenCalledWith(
      ctx.character.uuid,
      "attack",
      expect.any(Function),
    );
    expect(heldCards(ctx.world)).toHaveLength(0);
    expect(defendersOf(ctx)).toHaveLength(2);
  });

  it("gets its card when the run ends with it still open", async () => {
    // Arrange
    const ctx = await held();
    const run = inRun(ctx);
    ctx.world.rolls.push([53]);
    await rollBastionEvent(ctx.character, run.deps);

    // Act
    for (const post of run.posts) await post();

    // Assert
    expect(heldCards(ctx.world)).toHaveLength(1);
    expect(card(ctx.world).whisper).toEqual(["gm1", "gm2"]);
    expect(card(ctx.world).flags[M]).toMatchObject({
      card: "held",
      event: "attack",
      choiceId: heldChoice(ctx)?.id,
    });
  });

  it("gets no card once the GM answered it in the run", async () => {
    // Arrange
    const ctx = await held();
    const run = inRun(ctx);
    ctx.world.rolls.push([53]);
    await rollBastionEvent(ctx.character, run.deps);
    await answer(ctx, heldChoice(ctx)?.id ?? "", { how: "decline" }, GM);

    // Act
    for (const post of run.posts) await post();

    // Assert
    expect(heldCards(ctx.world)).toHaveLength(0);
  });

  it("is carded at once when no run takes it", async () => {
    // Arrange
    const ctx = await held();
    const deps = { ...ctx.deps, runHold: () => false };
    ctx.world.rolls.push([53]);

    // Act
    await rollBastionEvent(ctx.character, deps);

    // Assert
    expect(heldCards(ctx.world)).toHaveLength(1);
  });
});
