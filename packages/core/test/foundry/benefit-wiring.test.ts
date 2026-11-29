import { describe, expect, it, vi } from "vitest";
import { benefitAction } from "../../src/foundry/benefit-wiring.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

describe("benefitAction", () => {
  async function setup(owns: boolean) {
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "pub");
    world.documents.set(character.uuid, character);
    await ensureStorage(world, character);
    const answerBenefit = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "poured" }),
    );
    const action = benefitAction({
      port: world.port,
      userOwns: () => owns,
      services: (() => Promise.resolve({ answerBenefit })) as never,
      recipients: () => [],
      gmState: memoryGmState(),
    });
    return { character, action, answerBenefit };
  }

  it("queues an owner's request under the character, for the GM's chunk", async () => {
    // Arrange
    const ctx = await setup(true);
    const raw = { characterUuid: ctx.character.uuid, action: "pour" };

    // Act
    const prepared = ctx.action(raw, { id: "player1", isGM: false });
    const result = "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(prepared).toMatchObject({ key: ctx.character.uuid });
    expect(result).toEqual({ ok: true, value: "poured" });
  });

  it("refuses a player who doesn't own the character", async () => {
    const ctx = await setup(false);
    expect(
      ctx.action(
        { characterUuid: ctx.character.uuid },
        { id: "p2", isGM: false },
      ),
    ).toEqual({ ok: false, code: "forbidden" });
  });
});
