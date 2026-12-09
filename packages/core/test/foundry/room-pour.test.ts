import { describe, expect, it, vi } from "vitest";
import {
  askBenefit,
  pourDrink,
  type PourDeps,
} from "../../src/foundry/room-pour.ts";
import { characterWithFacility, fakeWorld, FakeActor } from "../fakes.ts";

function setup(picked: string | null = "Actor.x") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "pub");
  const npc = new FakeActor({ name: "Rat", type: "npc" });
  const gmOnly = new FakeActor({
    name: "GM's Hero",
    type: "character",
    ownership: { default: 0, gm1: 3 },
  });
  world.actors.push(npc, gmOnly);
  const askDrinker = vi.fn(() => Promise.resolve(picked));
  const deps: PourDeps = {
    port: world.port,
    askGm: vi.fn(() => Promise.resolve({ ok: true as const, value: "poured" })),
    outcomeAsk: () =>
      Promise.resolve({
        askNote: vi.fn(),
        askDrinker,
        askTrainees: vi.fn(),
        askGift: vi.fn(),
        askTheater: vi.fn(),
        askGarden: vi.fn(),
        askConstruct: vi.fn(),
      }),
  };
  return { world, character, facility, askDrinker, deps };
}

describe("pourDrink", () => {
  it("offers the player characters, then asks the GM's client to pour", async () => {
    // Arrange
    const ctx = setup(undefined);
    ctx.askDrinker.mockResolvedValueOnce(ctx.character.uuid);

    // Act
    await pourDrink(ctx.character, ctx.facility.id, "spider", ctx.deps);

    // Assert
    const question = (ctx.askDrinker.mock.calls[0] as unknown[])[0] as {
      characters: { uuid: string; name: string }[];
    };
    expect(question.characters).toEqual([
      { uuid: ctx.character.uuid, name: "Hero" },
    ]);
    expect(ctx.deps.askGm).toHaveBeenCalledWith("benefitAction", {
      characterUuid: ctx.character.uuid,
      action: "pour",
      facilityId: ctx.facility.id,
      drink: "spider",
      targetUuid: ctx.character.uuid,
    });
    expect(ctx.world.notices.at(-1)?.level).toBe("info");
  });

  it("asks nothing for an unknown drink or a closed dialog", async () => {
    const closed = setup(null);
    await pourDrink(
      closed.character,
      closed.facility.id,
      "spider",
      closed.deps,
    );
    await pourDrink(closed.character, closed.facility.id, "ale", closed.deps);
    expect(closed.deps.askGm).not.toHaveBeenCalled();
    expect(closed.askDrinker).toHaveBeenCalledTimes(1);
  });
});

describe("askBenefit", () => {
  it("asks the GM's client to start or stop Fortify Self", async () => {
    // Arrange
    const ctx = setup();

    // Act
    await askBenefit(ctx.character, ctx.facility.id, "meditate", ctx.deps);
    await askBenefit(ctx.character, ctx.facility.id, "fly", ctx.deps);

    // Assert
    expect(ctx.deps.askGm).toHaveBeenCalledTimes(1);
    expect(ctx.deps.askGm).toHaveBeenCalledWith("benefitAction", {
      characterUuid: ctx.character.uuid,
      action: "meditate",
      facilityId: ctx.facility.id,
    });
  });
});
