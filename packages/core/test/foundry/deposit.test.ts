import { describe, expect, it, vi } from "vitest";
import { deposit, type DepositDeps } from "../../src/foundry/deposit.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const coins = (gp: number) => ({ pp: 0, gp, ep: 0, sp: 0, cp: 0 });

interface Options {
  readonly isGM?: boolean;
  readonly canManage?: boolean;
  readonly settings?: Partial<ModuleSettings>;
}

async function setup(options: Options = {}) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  await character.update({ "system.currency": coins(100) });
  const bastion = await ensureStorage(world, character);
  await bastion.update({ "system.currency": coins(10) });
  const deps: DepositDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...options.settings }),
    isGM: () => options.isGM ?? false,
    canManage: () => options.canManage ?? true,
  };
  return { world, character, bastion, deps };
}

const away = { away: true, canCommunicate: true };

describe("deposit", () => {
  it("moves coins from the character into the bastion's purse", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();

    // Act
    const outcome = await deposit(character, { gp: "40" }, deps);

    // Assert
    expect(outcome).toBe("deposited");
    expect(character.system.currency).toMatchObject({ gp: 60 });
    expect(bastion.system.currency).toMatchObject({ gp: 50 });
  });

  it("refuses someone who doesn't manage the character", async () => {
    const { character, bastion, deps } = await setup({ canManage: false });

    expect(await deposit(character, { gp: 40 }, deps)).toBe("forbidden");
    expect(bastion.system.currency).toMatchObject({ gp: 10 });
  });

  it("refuses an owner who is away, since their coins aren't at the bastion", async () => {
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "presence", away);

    expect(await deposit(character, { gp: 40 }, deps)).toBe("away");
    expect(character.system.currency).toMatchObject({ gp: 100 });
  });

  it("lets the GM move coins while the owner is away", async () => {
    const { character, bastion, deps } = await setup({ isGM: true });
    await bastion.setFlag(M, "presence", away);

    expect(await deposit(character, { gp: 40 }, deps)).toBe("deposited");
  });

  it("lets an away owner deposit when the purse-only rule is off", async () => {
    const { character, bastion, deps } = await setup({
      settings: { awayPaysFromPurse: false },
    });
    await bastion.setFlag(M, "presence", away);

    expect(await deposit(character, { gp: 40 }, deps)).toBe("deposited");
  });

  it.each([
    [{}, "empty"],
    [{ gp: -3 }, "invalid"],
    [{ gp: 101 }, "too-much"],
  ] as const)("refuses %j as %s and moves nothing", async (request, reason) => {
    const { character, bastion, deps } = await setup();

    expect(await deposit(character, request, deps)).toBe(reason);
    expect(character.system.currency).toMatchObject({ gp: 100 });
    expect(bastion.system.currency).toMatchObject({ gp: 10 });
  });

  it("says so when the bastion isn't set up yet", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const deps: DepositDeps = {
      port: world.port,
      settings: () => DEFAULT_SETTINGS,
      isGM: () => false,
      canManage: () => true,
    };

    expect(await deposit(character, { gp: 1 }, deps)).toBe("no-bastion");
  });

  it("puts the character's coins back if the purse can't be updated", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    vi.spyOn(bastion, "update").mockRejectedValueOnce(new Error("offline"));

    // Act
    const attempt = deposit(character, { gp: 40 }, deps);

    // Assert
    await expect(attempt).rejects.toThrow("offline");
    expect(character.system.currency).toMatchObject({ gp: 100 });
  });

  it("keeps a payment the purse made while the coins were moving", async () => {
    // Arrange: a payment takes 6 gp from the purse between the two writes
    const { character, bastion, deps } = await setup();
    const update = character.update.bind(character);
    vi.spyOn(character, "update").mockImplementationOnce(async (changes) => {
      const done = await update(changes);
      await bastion.update({ "system.currency": coins(4) });
      return done;
    });

    // Act
    await deposit(character, { gp: 40 }, deps);

    // Assert
    expect(bastion.system.currency).toMatchObject({ gp: 44 });
  });

  it("refuses a second deposit while the first is still moving", async () => {
    const { character, deps } = await setup();

    const first = deposit(character, { gp: 10 }, deps);
    const second = deposit(character, { gp: 10 }, deps);

    expect(await second).toBe("busy");
    expect(await first).toBe("deposited");
    expect(character.system.currency).toMatchObject({ gp: 90 });
  });
});
