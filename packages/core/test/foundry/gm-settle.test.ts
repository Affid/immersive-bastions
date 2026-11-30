import { describe, expect, it, vi } from "vitest";
import { createEntry, type LedgerStatus } from "../../src/domain/ledger.ts";
import { tellOutcome } from "../../src/foundry/chat.ts";
import { readLedger } from "../../src/foundry/flags.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  depositAction,
  settleAction,
  type SettleDeps,
} from "../../src/foundry/gm-settle.ts";
import { setLocked } from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  removeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER: Caller = { id: "player1", isGM: false };
const STRANGER: Caller = { id: "player2", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };

async function setup(status: LedgerStatus = "awaiting", gp = 500) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  await character.update({ "system.currency.gp": gp });
  const bastion = await ensureStorage(world, character);
  const entry = createEntry({
    id: "e1",
    facilityId: facility.id,
    source: "order",
    order: "craft",
    amountGp: 200,
    status,
    createdAt: 1,
  });
  await bastion.setFlag(M, "ledger.e1", entry);
  const deps: SettleDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [],
    isGM: () => true,
    canManage: () => true,
    onError: vi.fn(),
    userOwns: (userId, actor) => actor.ownership[userId] === 3,
  };
  return { world, character, facility, bastion, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function settle(
  ctx: Ctx,
  how: string,
  caller: Caller = PLAYER,
  extra: object = {},
): Promise<GmAnswer> {
  const raw = {
    characterUuid: ctx.character.uuid,
    entryId: "e1",
    how,
    ...extra,
  };
  const prepared = settleAction(ctx.deps)(raw, caller);
  return "run" in prepared ? prepared.run() : prepared;
}

describe("settleAction", () => {
  it("queues under the character, as deposits do", async () => {
    const ctx = await setup();
    const raw = { characterUuid: ctx.character.uuid, entryId: "e1" };
    const settled = settleAction(ctx.deps)({ ...raw, how: "pay" }, PLAYER);
    const given = depositAction(ctx.deps)(
      { characterUuid: ctx.character.uuid, coins: { gp: 1 } },
      PLAYER,
    );
    expect("key" in settled && settled.key).toBe(ctx.character.uuid);
    expect("key" in given && given.key).toBe(ctx.character.uuid);
  });

  it("refuses a how that isn't a string, so a list can't pass for waive", async () => {
    const ctx = await setup();
    const raw = {
      characterUuid: ctx.character.uuid,
      entryId: "e1",
      how: ["waive"],
    };
    expect(settleAction(ctx.deps)(raw, PLAYER)).toEqual(refused("malformed"));
    expect(readLedger(ctx.bastion).e1?.status).toBe("awaiting");
  });

  it("pays the owner's entry on the GM's client", async () => {
    const ctx = await setup();
    expect(await settle(ctx, "pay")).toEqual({ ok: true, value: "settled" });
    expect(readLedger(ctx.bastion).e1?.status).toBe("paid");
    expect(ctx.character.system.currency).toMatchObject({ gp: 300 });
  });

  it("answers why an entry couldn't be paid", async () => {
    const ctx = await setup("awaiting", 0);
    expect(await settle(ctx, "pay")).toEqual({ ok: true, value: "short" });
  });

  it("forfeits locked results for the owner", async () => {
    const ctx = await setup("locked");
    await setLocked(ctx.bastion, ctx.facility.id, {
      items: [],
      ledgerId: "e1",
      completedAt: 1,
    });
    expect(await settle(ctx, "forfeit")).toEqual({
      ok: true,
      value: "settled",
    });
    expect(readLedger(ctx.bastion).e1?.status).toBe("forfeited");
  });

  it("lets only a GM waive or disband", async () => {
    const ctx = await setup();
    expect(await settle(ctx, "waive")).toEqual(refused("forbidden"));
    expect(await settle(ctx, "disband")).toEqual(refused("forbidden"));
    expect(await settle(ctx, "waive", GM)).toEqual({
      ok: true,
      value: "settled",
    });
  });

  it("refuses a player who doesn't own the character", async () => {
    const ctx = await setup();
    expect(await settle(ctx, "pay", STRANGER)).toEqual(refused("forbidden"));
    expect(readLedger(ctx.bastion).e1?.status).toBe("awaiting");
  });

  it.each([
    ["an unknown way", { how: "steal" }],
    ["an inherited name", { how: "toString" }],
    ["a bad entry id", { entryId: "a.b" }],
    ["a bad character", { characterUuid: "Scene.x" }],
  ])("refuses %s as malformed", async (_label, extra) => {
    const ctx = await setup();
    expect(await settle(ctx, "pay", PLAYER, extra)).toEqual(
      refused("malformed"),
    );
  });

  it("refuses a missing character or bastion", async () => {
    const ctx = await setup();
    expect(
      await settle(ctx, "pay", PLAYER, { characterUuid: "Actor.gone" }),
    ).toEqual(refused("missing"));
    removeActor(ctx.world, ctx.bastion);
    expect(await settle(ctx, "pay")).toEqual(refused("no-bastion"));
  });
});

describe("depositAction", () => {
  async function give(
    ctx: Ctx,
    coins: unknown,
    caller: Caller = PLAYER,
  ): Promise<GmAnswer> {
    const raw = { characterUuid: ctx.character.uuid, coins };
    const prepared = depositAction(ctx.deps)(raw, caller);
    return "run" in prepared ? prepared.run() : prepared;
  }

  it("moves the coins on the GM's client", async () => {
    const ctx = await setup();
    expect(await give(ctx, { gp: "50", sp: 0 })).toEqual({
      ok: true,
      value: "deposited",
    });
    expect(ctx.character.system.currency).toMatchObject({ gp: 450 });
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 50 });
  });

  it("refuses an owner who is away, but not the GM", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: false,
    });
    expect(await give(ctx, { gp: 5 })).toEqual({ ok: true, value: "away" });
    expect(await give(ctx, { gp: 5 }, GM)).toEqual({
      ok: true,
      value: "deposited",
    });
  });

  it.each([null, [], { gp: {} }, { gold: 5 }, { gp: "1".repeat(20) }])(
    "refuses the counts %j",
    async (coins) => {
      const ctx = await setup();
      expect(await give(ctx, coins)).toEqual(refused("malformed"));
    },
  );

  it("refuses someone else's character", async () => {
    const ctx = await setup();
    expect(await give(ctx, { gp: 5 }, STRANGER)).toEqual(refused("forbidden"));
  });
});

describe("tellOutcome", () => {
  const port = () => fakeWorld();

  it("tells a done outcome as news and returns true", () => {
    const world = port();
    expect(tellOutcome({ ok: true, value: "settled" }, "k", world.port)).toBe(
      true,
    );
    expect(world.notices).toEqual([{ level: "info", message: "k.settled" }]);
  });

  it.each(["applied", "dismissed"])(
    "tells a GM's %s held event as done",
    (value) => {
      const world = port();
      expect(tellOutcome({ ok: true, value }, "k", world.port)).toBe(true);
      expect(world.notices[0]?.level).toBe("info");
    },
  );

  it("warns about other outcomes and refusals", () => {
    const world = port();
    expect(tellOutcome({ ok: true, value: "short" }, "k", world.port)).toBe(
      false,
    );
    expect(tellOutcome(refused("no-gm"), "k", world.port)).toBe(false);
    expect(world.notices.map((n) => n.level)).toEqual(["warn", "warn"]);
    expect(world.notices[1]?.message).toContain("gm.refused.no-gm");
  });

  it("ignores an odd answer", () => {
    const world = port();
    expect(tellOutcome({ ok: true, value: 3 }, "k", world.port)).toBe(false);
    expect(world.notices).toEqual([]);
  });
});

describe("settling an event's entry", () => {
  it("ends its choice after a payment or a waiver", async () => {
    // Arrange
    const ctx = await setup();
    const afterSettle = vi.fn(() => Promise.resolve());
    const deps = { ...ctx.deps, afterSettle };
    const run = async (how: string, caller: Caller) => {
      const raw = { characterUuid: ctx.character.uuid, entryId: "e1", how };
      const prepared = settleAction(deps)(raw, caller);
      return "run" in prepared ? prepared.run() : prepared;
    };

    // Act
    const paid = await run("pay", PLAYER);

    // Assert
    expect(paid).toEqual({ ok: true, value: "settled" });
    expect(afterSettle).toHaveBeenCalledWith(ctx.character, "e1");
  });

  it("refuses an owner who can't pay this entry now, but not a GM", async () => {
    // Arrange
    const ctx = await setup();
    const deps = { ...ctx.deps, payRefusal: () => "away" };
    const run = async (caller: Caller) => {
      const raw = {
        characterUuid: ctx.character.uuid,
        entryId: "e1",
        how: "pay",
      };
      const prepared = settleAction(deps)(raw, caller);
      return "run" in prepared ? prepared.run() : prepared;
    };

    // Act
    const player = await run(PLAYER);

    // Assert
    expect(player).toEqual({ ok: true, value: "away" });
    expect(readLedger(ctx.bastion).e1?.status).toBe("awaiting");
    expect(await run(GM)).toEqual({ ok: true, value: "settled" });
  });

  it("doesn't end a choice when nothing was settled", async () => {
    // Arrange
    const ctx = await setup("awaiting", 0);
    const afterSettle = vi.fn(() => Promise.resolve());
    const raw = {
      characterUuid: ctx.character.uuid,
      entryId: "e1",
      how: "pay",
    };

    // Act
    const prepared = settleAction({ ...ctx.deps, afterSettle })(raw, PLAYER);
    const answer = "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(answer).toEqual({ ok: true, value: "short" });
    expect(afterSettle).not.toHaveBeenCalled();
  });
});
