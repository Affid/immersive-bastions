import { describe, expect, it, vi } from "vitest";
import { readLedger } from "../../src/foundry/flags.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  chargeUpkeep,
  disbandUnfed,
  type UpkeepDeps,
} from "../../src/foundry/upkeep.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup(
  options: { purse?: number; coins?: number; gm?: boolean } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "warRoom");
  character.system.currency = {
    pp: 0,
    gp: options.coins ?? 0,
    ep: 0,
    sp: 0,
    cp: 0,
  };
  const bastion = await ensureStorage(world, character);
  bastion.system.currency = {
    pp: 0,
    gp: options.purse ?? 0,
    ep: 0,
    sp: 0,
    cp: 0,
  };
  const army = new FakeActor({
    name: "Hero's army",
    type: "npc",
    flags: { [M]: { ownerUuid: character.uuid, role: "army" } },
  });
  world.actors.push(army);
  await facility.setFlag(M, "army", {
    actorId: army.id,
    guards: 100,
    horses: 20,
  });
  const deps: UpkeepDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [],
    isGM: () => options.gm ?? true,
    canManage: () => true,
    onError: vi.fn(),
    recipients: () => ["gm1", "player1"],
  };
  return { world, character, facility, bastion, army, deps };
}

const entries = (bastion: FakeActor) => Object.values(readLedger(bastion));

describe("chargeUpkeep", () => {
  it("feeds the army from the purse first: 1 gp a day per guard and horse", async () => {
    // Arrange
    const { character, bastion, deps } = await setup({
      purse: 1000,
      coins: 50,
    });

    // Act: one day
    await chargeUpkeep(character, 1, deps);

    // Assert
    expect(bastion.system.currency?.gp).toBe(880);
    expect(character.system.currency?.gp).toBe(50);
    expect(entries(bastion)).toEqual([
      expect.objectContaining({
        source: "upkeep",
        amountGp: 120,
        status: "paid",
      }),
    ]);
  });

  it("takes the owner's coins once the purse runs out", async () => {
    const { character, bastion, deps } = await setup({ purse: 100, coins: 50 });

    await chargeUpkeep(character, 1, deps);

    expect(bastion.system.currency?.gp).toBe(0);
    expect(character.system.currency?.gp).toBe(30);
  });

  it("pays what it can and asks about the rest on a card", async () => {
    // Arrange: a week costs 840 gp; there are 500
    const { world, character, bastion, deps } = await setup({ purse: 500 });

    // Act
    await chargeUpkeep(character, 7, deps);

    // Assert
    const [paid, owed] = entries(bastion);
    expect(paid).toMatchObject({ amountGp: 500, status: "paid" });
    expect(owed).toMatchObject({
      amountGp: 340,
      status: "awaiting",
      source: "upkeep",
    });
    const card = world.messages.at(-1) as {
      whisper: string[];
      flags: Record<string, Record<string, unknown>>;
    };
    expect(card.whisper).toEqual(["gm1", "player1"]);
    expect(card.flags[M]).toMatchObject({ card: "upkeep", ledgerId: owed?.id });
  });

  it("puts a payment that fails on a card too, and reports the error", async () => {
    // Arrange: the purse's update fails once
    const { world, character, bastion, deps } = await setup({ purse: 1000 });
    const failure = new Error("offline");
    const update = bastion.update.bind(bastion);
    bastion.update = vi.fn((changes: Record<string, unknown>) =>
      "system.currency" in changes ? Promise.reject(failure) : update(changes),
    );

    // Act
    await chargeUpkeep(character, 1, deps);

    // Assert
    const [entry] = entries(bastion);
    expect(entry).toMatchObject({ amountGp: 120, status: "awaiting" });
    const card = world.messages.at(-1) as {
      flags: Record<string, Record<string, unknown>>;
    };
    expect(card.flags[M]).toMatchObject({
      card: "upkeep",
      ledgerId: entry?.id,
    });
    expect(deps.onError).toHaveBeenCalledWith(failure);
  });

  it("asks about all of it when nothing can be paid", async () => {
    const { world, character, bastion, deps } = await setup();

    await chargeUpkeep(character, 1, deps);

    expect(entries(bastion)).toEqual([
      expect.objectContaining({ amountGp: 120, status: "awaiting" }),
    ]);
    expect(world.messages).toHaveLength(1);
  });

  it("charges nothing without an army or days", async () => {
    const { character, facility, bastion, deps } = await setup({ purse: 1000 });
    await chargeUpkeep(character, 0, deps);
    await facility.unsetFlag(M, "army");
    await chargeUpkeep(character, 7, deps);

    expect(entries(bastion)).toEqual([]);
  });
});

describe("disbandUnfed", () => {
  it("sends the army home and waives what it was owed", async () => {
    // Arrange
    const { character, facility, bastion, army, deps } = await setup();
    await chargeUpkeep(character, 1, deps);
    const [owed] = entries(bastion);

    // Act
    const outcome = await disbandUnfed(character, owed?.id ?? "", deps);

    // Assert
    expect(outcome).toBe("settled");
    expect(entries(bastion)[0]).toMatchObject({ status: "waived" });
    expect(facility.getFlag(M, "army")).toBeUndefined();
    expect(army.deleted).toBe(true);
  });

  it("deletes no one else's actor through a forged army pointer", async () => {
    // Arrange: the War Room points at another character's army
    const { world, character, facility, bastion, deps } = await setup();
    await chargeUpkeep(character, 1, deps);
    const [owed] = entries(bastion);
    const theirs = new FakeActor({
      name: "Their army",
      type: "npc",
      flags: { [M]: { ownerUuid: "Actor.someoneElse", role: "army" } },
    });
    world.actors.push(theirs);
    await facility.setFlag(M, "army", {
      actorId: theirs.id,
      guards: 100,
      horses: 0,
    });

    // Act
    await disbandUnfed(character, owed?.id ?? "", deps);

    // Assert
    expect(theirs.deleted).toBe(false);
  });

  it("is the GM's alone", async () => {
    const { character, bastion, army, deps } = await setup({ gm: false });
    await chargeUpkeep(character, 1, deps);
    const [owed] = entries(bastion);

    expect(await disbandUnfed(character, owed?.id ?? "", deps)).toBe(
      "forbidden",
    );
    expect(army.deleted).toBe(false);
  });
});
