import { describe, expect, it, vi } from "vitest";
import type { ChoiceDeps } from "../../src/foundry/choice-buttons.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { applyAllHeld, heldEvents } from "../../src/foundry/held-apply.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

/** Two characters, each with held events and an owner's choice. */
async function setup(replies: Record<string, GmAnswer> = {}) {
  const world = fakeWorld();
  const first = characterWithFacility(world).character;
  const second = characterWithFacility(world).character;
  const bastion = await ensureStorage(world, first);
  const otherBastion = await ensureStorage(world, second);
  await bastion.setFlag(M, "eventChoices", {
    late: { id: "late", kind: "held", turn: 3, event: "treasure" },
    early: { id: "early", kind: "held", turn: 1, event: "attack" },
    aid: { id: "aid", kind: "aid", turn: 0 },
  });
  await otherBastion.setFlag(M, "eventChoices", {
    other: { id: "other", kind: "held", turn: 0, event: "guest" },
  });
  const askGm = vi.fn((_action: string, payload: unknown) => {
    const { choiceId } = payload as { choiceId: string };
    return Promise.resolve(
      replies[choiceId] ?? { ok: true as const, value: "applied" },
    );
  });
  const deps: ChoiceDeps = {
    port: world.port,
    isGM: () => true,
    canManage: () => true,
    askGm,
    tell: vi.fn(() => false),
    onError: vi.fn(),
  };
  const asked = () =>
    askGm.mock.calls.map(([, p]) => (p as { choiceId: string }).choiceId);
  return { world, characters: [first, second], bastion, deps, asked };
}

describe("heldEvents", () => {
  it("lists only held events, oldest first", async () => {
    const { bastion } = await setup();

    const held = heldEvents(bastion).map((c) => c.id);

    expect(held).toEqual(["early", "late"]);
  });
});

describe("applyAllHeld", () => {
  it("applies each character's held events in turn, oldest first", async () => {
    // Arrange
    const { characters, deps, asked, world } = await setup();

    // Act
    await applyAllHeld(characters, deps);

    // Assert
    expect(asked()).toEqual(["early", "late", "other"]);
    expect(deps.askGm).toHaveBeenCalledWith("eventAnswer", {
      characterUuid: characters[0]?.uuid,
      choiceId: "early",
      answer: { how: "apply" },
    });
    expect(world.notices).toEqual([
      { level: "info", message: `${M}.console.appliedAll {"count":"3"}` },
    ]);
  });

  it("skips one another GM already answered, and counts the rest", async () => {
    // Arrange
    const gone = { ok: true as const, value: "gone" };
    const { characters, deps, asked, world } = await setup({ early: gone });

    // Act
    await applyAllHeld(characters, deps);

    // Assert
    expect(asked()).toEqual(["early", "late", "other"]);
    expect(deps.tell).not.toHaveBeenCalled();
    expect(world.notices[0]?.message).toContain('{"count":"2"}');
  });

  it("stops at the first refusal and tells it", async () => {
    // Arrange
    const refusal = { ok: false as const, code: "no-gm" };
    const { characters, deps, asked, world } = await setup({ early: refusal });

    // Act
    await applyAllHeld(characters, deps);

    // Assert
    expect(asked()).toEqual(["early"]);
    expect(deps.tell).toHaveBeenCalledWith(refusal, `${M}.events.outcome`);
    expect(world.notices).toEqual([]);
  });
});
