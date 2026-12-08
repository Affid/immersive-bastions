import { describe, expect, it, vi } from "vitest";
import { refused } from "../../src/foundry/gm-request.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  TAKE_COINS_ACTION,
  takeCoinsAction,
} from "../../src/foundry/take-coins-wiring.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

describe("takeCoinsAction", () => {
  async function setup(owns: boolean) {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    world.documents.set(character.uuid, character);
    const bastion = await ensureStorage(world, character);
    const takeCoins = vi.fn(() =>
      Promise.resolve({ ok: true as const, value: "taken" }),
    );
    const settings = () => DEFAULT_SETTINGS;
    const env = {
      port: world.port,
      userOwns: () => owns,
      services: (() => Promise.resolve({ takeCoins })) as never,
      settings,
    };
    const action = takeCoinsAction(env);
    return { character, bastion, action, takeCoins, env };
  }

  it("has a name of its own", () => {
    expect(TAKE_COINS_ACTION).toBe("takeCoins");
  });

  it("queues an owner's request under the character, for the GM's chunk", async () => {
    // Arrange
    const ctx = await setup(true);
    const raw = { characterUuid: ctx.character.uuid, coins: { gp: 3 } };
    const caller = { id: "player1", isGM: false };

    // Act
    const prepared = ctx.action(raw, caller);
    const result = "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(prepared).toMatchObject({ key: ctx.character.uuid });
    expect(result).toEqual({ ok: true, value: "taken" });
    expect(ctx.takeCoins).toHaveBeenCalledWith(
      { character: ctx.character, bastion: ctx.bastion },
      raw,
      caller,
      ctx.env,
    );
  });

  it("refuses a player who doesn't own the character", async () => {
    const ctx = await setup(false);

    expect(
      ctx.action(
        { characterUuid: ctx.character.uuid },
        { id: "p2", isGM: false },
      ),
    ).toEqual(refused("forbidden"));
  });

  it("refuses a payload without a character", async () => {
    const ctx = await setup(true);

    expect(ctx.action(null, { id: "gm1", isGM: true })).toEqual(
      refused("malformed"),
    );
  });
});
