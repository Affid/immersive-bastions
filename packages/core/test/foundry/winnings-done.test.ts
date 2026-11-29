import { describe, expect, it } from "vitest";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { winningsDone } from "../../src/foundry/winnings-done.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const NO_DEAL = { operation: null, value: null, creatures: [], stocked: false };

async function setup(record: object | null = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "gamingHall");
  const bastion = await ensureStorage(world, character);
  if (record)
    await bastion.setFlag(M, `orderRecords.${facility.id}`, {
      entryId: null,
      order: "trade",
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "vast",
      trade: NO_DEAL,
      days: 7,
      costGp: 0,
      recruit: null,
      note: null,
      issuedAt: 1,
      by: "player1",
      ...record,
    });
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  return {
    world,
    facility: facility as unknown as FacilityItem,
    bastion,
    deps,
  };
}

const lastCard = (ctx: Awaited<ReturnType<typeof setup>>): string =>
  JSON.stringify(ctx.world.messages.at(-1));

describe("the Gaming Hall's winnings", () => {
  it("rolls the band's dice and puts the gold in the bastion's purse", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.rolls.push([63], [4, 5]);

    // Act
    await winningsDone(ctx.facility, ctx.deps);

    // Assert: 51-85 is 2d6 x 10
    expect(ctx.bastion.system.currency?.gp).toBe(90);
    expect(lastCard(ctx)).toContain("research.card.winnings");
    expect(lastCard(ctx)).toContain("&quot;gold&quot;:&quot;90&quot;");
    expect(lastCard(ctx)).toContain("2d6 * 10");
  });

  it("pays nothing for a trade the GM's client didn't record as free", async () => {
    // Arrange: none recorded, a costly one, one with a deal
    const contexts = await Promise.all([
      setup(null),
      setup({ costGp: 300 }),
      setup({ trade: { ...NO_DEAL, operation: "buy", value: 300 } }),
    ]);

    // Act
    for (const ctx of contexts) await winningsDone(ctx.facility, ctx.deps);

    // Assert
    for (const ctx of contexts) {
      expect(ctx.bastion.system.currency?.gp ?? 0).toBe(0);
      expect(lastCard(ctx)).toContain("research.card.winningsUnrecorded");
    }
  });
});
