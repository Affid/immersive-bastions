import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  recordAction,
  type RecordResult,
} from "../../src/foundry/gm-record.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import { auditBastion } from "../../src/foundry/order-audit.ts";
import type { CostLookups } from "../../src/foundry/order-facts.ts";
import { holdOf, orderRecordOf } from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };
const GM = { id: "gm1", isGM: true };

/** A Guildhall running a recruit of `days`, its card typed with `typed`. */
async function setup(guild: string | undefined, days = 7, typed = days) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "guildhall", {
    progress: { value: 0, max: days, order: "recruit", paid: false },
    size: "vast",
  });
  world.documents.set(character.uuid, character);
  if (guild) await facility.setFlag(M, "guild", guild);
  const bastion = await ensureStorage(world, character);
  const card = Object.assign(
    new FakeItem({
      name: "card",
      type: "bastionOrder",
      system: { order: "recruit", costs: { gold: 0, days: typed } },
    }),
    { speaker: { actor: character.id }, author: { id: "player1" } },
  );
  const lookups: CostLookups = {
    craftCost: () => Promise.resolve(undefined),
    livestockWorth: () => Promise.resolve(0),
    facilitySizes: () => [],
    orderDays: () => undefined,
  };
  const shared = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    lookups,
    categoryOf: () => undefined,
  };
  const recordDeps = {
    ...shared,
    messages: () => [card as unknown as ChatMessageDocument],
    isGM: () => true,
    canManage: () => true,
    userOwns: () => true,
    message: () => card as unknown as ChatMessageDocument,
    gmIds: () => ["gm1"],
    gm: memoryGmState(),
  };
  const auditDeps = { ...shared, gmIds: () => ["gm1"] };
  const payload = {
    characterUuid: character.uuid,
    facilityId: facility.id,
    messageId: card.id,
    buyBaseItem: false,
    replay: false,
  };
  const roll = vi.spyOn(world.port, "roll");
  return {
    world,
    character,
    facility,
    bastion,
    card,
    recordDeps,
    auditDeps,
    payload,
    roll,
  };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function record(
  ctx: Ctx,
  caller = PLAYER,
  replay = false,
): Promise<GmAnswer> {
  const prepared = recordAction(ctx.recordDeps)(
    { ...ctx.payload, replay },
    caller,
  );
  return "run" in prepared ? prepared.run() : prepared;
}

const valueOf = (answer: GmAnswer): RecordResult => {
  if (!answer.ok) throw new Error(`refused: ${answer.code}`);
  return answer.value as RecordResult;
};

describe("recording a Guildhall's recruit", () => {
  it.each(["adventurers", "thieves"])(
    "rolls the %s guild's days and sets them on the room, card and record",
    async (guild) => {
      // Arrange
      const ctx = await setup(guild);
      ctx.world.rolls.push([3]);

      // Act
      const result = valueOf(await record(ctx));

      // Assert
      expect(ctx.roll).toHaveBeenCalledExactlyOnceWith("1d6 + 1");
      expect(result).toMatchObject({ days: 3, costGp: 0, corrected: true });
      expect(ctx.facility.system.progress).toMatchObject({ max: 3 });
      expect(ctx.card.system.costs).toMatchObject({ days: 3 });
      expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
        order: "recruit",
        days: 3,
        recruit: { kind: "guild", guild },
      });
    },
  );

  it("sets rolled days longer than the player typed, too", async () => {
    const ctx = await setup("thieves", 2);
    ctx.world.rolls.push([5]);

    const result = valueOf(await record(ctx));

    expect(result.days).toBe(5);
    expect(ctx.facility.system.progress).toMatchObject({ max: 5 });
  });

  it("rolls a run's replay of a planned order, even on the GM's client", async () => {
    const ctx = await setup("adventurers");
    ctx.world.rolls.push([4]);

    expect(valueOf(await record(ctx, GM, true)).days).toBe(4);
    expect(ctx.facility.system.progress).toMatchObject({ max: 4 });
  });

  it("keeps the usual days for the other guilds, without a roll", async () => {
    const ctx = await setup("bakers", 3);

    const result = valueOf(await record(ctx));

    expect(ctx.roll).not.toHaveBeenCalled();
    expect(result).toMatchObject({ days: 7, corrected: true });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.recruit).toEqual({
      kind: "guild",
      guild: "bakers",
    });
  });

  it("keeps a GM's own numbers, without a roll", async () => {
    const ctx = await setup("adventurers", 12);

    const result = valueOf(await record(ctx, GM));

    expect(ctx.roll).not.toHaveBeenCalled();
    expect(result).toMatchObject({ days: 12, corrected: false });
    expect(ctx.facility.system.progress).toMatchObject({ max: 12 });
  });

  it("refuses and clears the room without a guild", async () => {
    const ctx = await setup(undefined);

    expect(await record(ctx)).toEqual(refused("bad-recruit"));
    expect(ctx.facility.system.progress).toMatchObject({
      order: "",
      max: null,
    });
    expect(ctx.roll).not.toHaveBeenCalled();
  });
});

describe("the check before an advance, on a Guildhall", () => {
  it("passes an order recorded with fewer rolled days, rolling nothing", async () => {
    // Arrange
    const ctx = await setup("thieves");
    ctx.world.rolls.push([2]);
    await record(ctx);
    ctx.roll.mockClear();

    // Act
    await auditBastion(ctx.character, ctx.auditDeps);

    // Assert
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.roll).not.toHaveBeenCalled();
    expect(ctx.facility.system.progress).toMatchObject({ max: 2 });
  });

  it("records an order it finds with its own days, rolling nothing", async () => {
    const ctx = await setup("adventurers", 5);

    await auditBastion(ctx.character, ctx.auditDeps);

    expect(ctx.roll).not.toHaveBeenCalled();
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      days: 5,
      recruit: { kind: "guild", guild: "adventurers" },
    });
    expect(ctx.facility.system.progress).toMatchObject({ max: 5 });
  });

  it("holds an order it finds without a guild", async () => {
    const ctx = await setup(undefined);

    await auditBastion(ctx.character, ctx.auditDeps);

    expect(holdOf(ctx.bastion, ctx.facility.id)?.reason).toBe("unrecorded");
  });
});
