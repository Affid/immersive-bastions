import { describe, expect, it } from "vitest";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import { takeCoins } from "../../src/foundry/take-coins.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };
const coins = (gp: number, sp = 0) => ({ pp: 0, gp, ep: 0, sp, cp: 0 });
const away = { away: true, canCommunicate: true };

async function setup(settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  await character.update({ "system.currency": coins(5) });
  const bastion = await ensureStorage(world, character);
  await bastion.update({ "system.currency": coins(100, 7) });
  const deps = { settings: () => ({ ...DEFAULT_SETTINGS, ...settings }) };
  const take = (raw: unknown, caller: Caller = PLAYER) =>
    takeCoins({ character, bastion }, raw, caller, deps);
  return { world, character, bastion, take };
}

describe("takeCoins", () => {
  it("moves coins from the purse to the character", async () => {
    // Arrange
    const { character, bastion, take } = await setup();

    // Act
    const answer = await take({ coins: { gp: "40", sp: 7 } });

    // Assert
    expect(answer).toEqual({ ok: true, value: "taken" });
    expect(character.system.currency).toEqual(coins(45, 7));
    expect(bastion.system.currency).toEqual(coins(60));
  });

  it("never takes more than the purse holds, read when it runs", async () => {
    // Arrange: a payment took coins after the request was sent
    const { character, bastion, take } = await setup();
    await bastion.update({ "system.currency.gp": 30 });

    // Act
    const answer = await take({ coins: { gp: 40 } });

    // Assert
    expect(answer).toEqual({ ok: true, value: "too-much" });
    expect(character.system.currency).toEqual(coins(5));
    expect(bastion.system.currency).toEqual(coins(30, 7));
  });

  it("refuses an owner who is away, as Deposit does", async () => {
    const { character, bastion, take } = await setup();
    await bastion.setFlag(M, "presence", away);

    expect(await take({ coins: { gp: 1 } })).toEqual({
      ok: true,
      value: "away",
    });
    expect(character.system.currency).toEqual(coins(5));
  });

  it("lets the GM move coins while the owner is away", async () => {
    const { bastion, take } = await setup();
    await bastion.setFlag(M, "presence", away);

    expect(await take({ coins: { gp: 1 } }, GM)).toEqual({
      ok: true,
      value: "taken",
    });
  });

  it("lets an away owner take when the purse-only rule is off", async () => {
    const { bastion, take } = await setup({ awayPaysFromPurse: false });
    await bastion.setFlag(M, "presence", away);

    expect(await take({ coins: { gp: 1 } })).toEqual({
      ok: true,
      value: "taken",
    });
  });

  it.each([
    ["nothing", {}, "empty"],
    ["a broken count", { gp: "1.5" }, "invalid"],
  ])("answers %s with its reason", async (_label, counts, reason) => {
    const { take } = await setup();

    expect(await take({ coins: counts })).toEqual({ ok: true, value: reason });
  });

  it.each([null, [], { coins: null }, { coins: { gold: 1 } }, { coins: [] }])(
    "refuses the payload %j",
    async (raw) => {
      const { take } = await setup();

      expect(await take(raw)).toEqual(refused("malformed"));
    },
  );

  it("puts the coins back in the purse when the character can't take them", async () => {
    // Arrange
    const { character, bastion, take } = await setup();
    character.update = () => Promise.reject(new Error("refused"));

    // Act
    const taking = take({ coins: { gp: 40 } });

    // Assert
    await expect(taking).rejects.toThrow("refused");
    expect(bastion.system.currency).toEqual(coins(100, 7));
  });
});
