import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import type { EventAsk } from "../../src/foundry/choice-buttons.ts";
import {
  runChoices,
  type RunChoiceDeps,
} from "../../src/foundry/run-choices.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

interface Stored {
  readonly id: string;
  readonly ledgerId?: string;
  readonly [key: string]: unknown;
}

async function setup(
  choices: Record<string, Stored>,
  actions: (string | null)[],
) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, "eventChoices", choices);
  // The GM's client ends a choice it answers.
  const end = (choiceId: string) =>
    bastion.unsetFlag(M, `eventChoices.${choiceId}`);
  const askGm = vi.fn(async (_action: string, payload: unknown) => {
    const p = payload as { choiceId?: string; entryId?: string };
    const id =
      p.choiceId ??
      Object.values(choices).find((c) => c.ledgerId === p.entryId)?.id;
    if (id) await end(id);
    return { ok: true as const, value: "declined" };
  });
  const ask: EventAsk = {
    sendDefenders: vi.fn(async (_c: unknown, choice: { id: string }) => {
      await end(choice.id);
      return { ok: true as const, value: "sent" };
    }),
    pickPotion: vi.fn(() => Promise.resolve(undefined)),
    pickScroll: vi.fn(() => Promise.resolve(undefined)),
  };
  const choose = vi.fn(() => Promise.resolve(actions.shift() ?? null));
  const deps: RunChoiceDeps = {
    port: world.port,
    isGM: () => true,
    canManage: () => true,
    askGm,
    tell: vi.fn(() => true),
    onError: vi.fn(),
    choose,
    ask,
  };
  // Choices of turn 3 or before were open before the week.
  const since = new Set(
    Object.values(choices)
      .filter((c) => (c.turn as number) <= 3)
      .map((c) => c.id),
  );
  return { world, character, bastion, deps, ask, choose, askGm, since };
}

describe("runChoices", () => {
  it("goes on when the week left no choice, asking nothing", async () => {
    // Arrange: a choice from before the run only
    const ctx = await setup({ a: { id: "a", kind: "aid", turn: 3 } }, []);

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("go");
    expect(ctx.choose).not.toHaveBeenCalled();
  });

  it("asks the GM about a new choice and answers it for the owner", async () => {
    // Arrange
    const ctx = await setup({ a: { id: "a", kind: "aid", turn: 4 } }, [
      "decline",
    ]);

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("go");
    const [title, content, buttons] = ctx.choose.mock.calls[0] as unknown as [
      string,
      string,
      { action: string }[],
    ];
    expect(title).toBe(`${M}.events.run.title`);
    expect(content).toContain(`${M}.events.run.text`);
    expect(buttons.map((b) => b.action)).toEqual(["send", "decline", "stop"]);
    expect(ctx.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: ctx.character.uuid,
      choiceId: "a",
      answer: { how: "decline" },
    });
  });

  it("asks the GM to apply or dismiss a held event, and applies it", async () => {
    // Arrange
    const ctx = await setup(
      { h: { id: "h", kind: "held", turn: 4, event: "attack" } },
      ["apply"],
    );

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("go");
    const [, content, buttons] = ctx.choose.mock.calls[0] as unknown as [
      string,
      string,
      { action: string; label: string }[],
    ];
    expect(content).toContain(`${M}.events.names.attack`);
    // The GM's own decision, not an answer for the owner
    expect(content).toContain(`${M}.events.run.held`);
    expect(content).not.toContain(`${M}.events.run.text`);
    expect(buttons.map((b) => b.action)).toEqual(["apply", "decline", "stop"]);
    expect(buttons[1]?.label).toBe(`${M}.events.buttons.dismiss`);
    expect(ctx.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: ctx.character.uuid,
      choiceId: "h",
      answer: { how: "apply" },
    });
  });

  it("pays an opportunity through the ledger, at its price", async () => {
    // Arrange
    const ctx = await setup(
      { o: { id: "o", kind: "opportunity", turn: 4, ledgerId: "e1" } },
      ["pay"],
    );
    await ctx.bastion.setFlag(
      M,
      "ledger.e1",
      createEntry({
        id: "e1",
        facilityId: "",
        source: "event",
        amountGp: 500,
        status: "awaiting",
        createdAt: 0,
      }),
    );

    // Act
    await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    const buttons = (ctx.choose.mock.calls[0] as unknown as unknown[])[2] as {
      label: string;
    }[];
    expect(buttons[0]?.label).toContain('{"gold":"500"}');
    expect(ctx.askGm).toHaveBeenCalledWith("settleEntry", {
      characterUuid: ctx.character.uuid,
      entryId: "e1",
      how: "pay",
    });
    expect(ctx.deps.tell).toHaveBeenCalledWith(
      expect.anything(),
      `${M}.cards.outcome`,
    );
  });

  it("sends defenders through the dialogs and picks Inner Peace's event", async () => {
    // Arrange
    const ctx = await setup(
      {
        a: { id: "a", kind: "aid", turn: 4 },
        p: { id: "p", kind: "peace", turn: 5, events: ["attack", "treasure"] },
      },
      ["send", "take1"],
    );

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("go");
    expect(ctx.ask.sendDefenders).toHaveBeenCalled();
    expect(ctx.askGm).toHaveBeenCalledWith(
      "eventAnswer",
      expect.objectContaining({ answer: { how: "take", pick: 1 } }),
    );
  });

  it("leaves a discovery to the owner without asking again", async () => {
    // Arrange
    const ctx = await setup({ d: { id: "d", kind: "discovery", turn: 4 } }, [
      "leave",
    ]);

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("go");
    expect(ctx.choose).toHaveBeenCalledOnce();
    expect(ctx.askGm).not.toHaveBeenCalled();
  });

  it.each([["stop"], [null], ["leave"]])(
    "stops the run when the GM picks %s where it isn't offered or stops",
    async (action) => {
      // Arrange: leave is offered for a discovery only
      const ctx = await setup({ a: { id: "a", kind: "aid", turn: 4 } }, [
        action,
      ]);

      // Act / Assert
      expect(await runChoices([ctx.character], ctx.since, ctx.deps)).toBe(
        "stop",
      );
    },
  );

  it("stops after asking too often, when nothing gets answered", async () => {
    // Arrange: every picker is closed
    const ctx = await setup(
      { d: { id: "d", kind: "discovery", turn: 4 } },
      Array.from({ length: 60 }, () => "potion"),
    );

    // Act
    const result = await runChoices([ctx.character], ctx.since, ctx.deps);

    // Assert
    expect(result).toBe("stop");
    expect(ctx.choose).toHaveBeenCalledTimes(50);
  });
});
