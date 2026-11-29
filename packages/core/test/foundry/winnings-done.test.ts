import { describe, expect, it } from "vitest";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { winningsDone } from "../../src/foundry/winnings-done.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup(withBastion = true) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "gamingHall");
  const bastion = withBastion
    ? await ensureStorage(world, character)
    : undefined;
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  return {
    world,
    facility: facility as unknown as FacilityItem,
    bastion,
    deps,
  };
}

describe("the Gaming Hall's winnings", () => {
  it("rolls the band's dice and puts the gold in the bastion's purse", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.rolls.push([63], [4, 5]);

    // Act
    await winningsDone(ctx.facility, ctx.deps);

    // Assert: 51-85 is 2d6 x 10
    expect(ctx.bastion?.system.currency?.gp).toBe(90);
    const card = JSON.stringify(ctx.world.messages.at(-1));
    expect(card).toContain("research.card.winnings");
    expect(card).toContain("&quot;gold&quot;:&quot;90&quot;");
    expect(card).toContain("2d6 * 10");
  });

  it("tells the GM to hand it out when there is no bastion actor", async () => {
    // Arrange
    const ctx = await setup(false);
    ctx.world.rolls.push([99], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);

    // Act
    await winningsDone(ctx.facility, ctx.deps);

    // Assert
    const card = JSON.stringify(ctx.world.messages.at(-1));
    expect(card).toContain("research.card.winningsNoPurse");
    expect(card).toContain("&quot;gold&quot;:&quot;100&quot;");
  });
});
