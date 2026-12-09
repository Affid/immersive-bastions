import { describe, expect, it, vi } from "vitest";
import {
  createEntry,
  transition,
  type LedgerEntry,
} from "../../src/domain/ledger.ts";
import { recordFor, type OrderRecord } from "../../src/domain/order-record.ts";
import { readLedger, readTurnRecord } from "../../src/foundry/flags.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { changeOrder } from "../../src/foundry/order-change-chunk.ts";
import type { OrderChangeDeps } from "../../src/foundry/order-cancel-run.ts";
import { orderKit } from "../../src/foundry/order-change-wiring.ts";
import { dropRite } from "../../src/foundry/rite-grant.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { holdOf } from "../../src/foundry/room-store.ts";
import { recordOf } from "../../src/foundry/order-records.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

/** An entry paid with its split kept, as payments.ts keeps it. */
const withPaidFrom = (entry: LedgerEntry, paidFrom: number): LedgerEntry =>
  Object.freeze({ ...entry, paidFrom });

const M = "immersive-bastions";
const C = "immersive-bastions.cards.cancelled";
const SWORD = "Compendium.dnd5e.items.Item.sword";
const OWNER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };

interface Options {
  readonly subtype?: string;
  readonly system?: object;
  readonly record?: Partial<OrderRecord>;
  readonly entry?: LedgerEntry | null;
  readonly settings?: Partial<ModuleSettings>;
}

const awaiting = (): LedgerEntry =>
  createEntry({
    id: "e1",
    facilityId: "set-later",
    source: "order",
    order: "craft",
    amountGp: 15,
    status: "awaiting",
    createdAt: 1,
  });

/** Paid 10 gp from the owner's coins and 5 gp from the purse. */
const paid = (): LedgerEntry =>
  withPaidFrom(transition(awaiting(), "paid", 2, "Actor.hero"), 1000);

async function setup(options: Options = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(
    world,
    options.subtype ?? "smithy",
    {
      progress: { value: 0, max: 10, order: "craft", paid: true },
      craft: { item: SWORD, quantity: 1 },
      size: "roomy",
      ...options.system,
    },
  );
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.update({
    "system.currency": { pp: 0, gp: 20, ep: 0, sp: 0, cp: 0 },
  });
  const card = new FakeItem({ name: "card", type: "bastionOrder" });
  const entry = options.entry === undefined ? paid() : options.entry;
  if (entry)
    await bastion.setFlag(M, `ledger.${entry.id}`, {
      ...entry,
      facilityId: facility.id,
    });
  const room = facility.system as { progress: { order: string } };
  const record: OrderRecord = {
    ...recordFor(
      {
        order: room.progress.order,
        days: 10,
        craftItem: SWORD,
        quantity: 1,
        buildingSize: null,
        size: "roomy",
        special: true,
        trade: null,
      },
      {
        entryId: entry?.id ?? null,
        costGp: 15,
        recruit: null,
        issuedAt: 1,
        by: "player1",
        messageId: card.id,
        turn: 0,
      },
    ),
    ...options.record,
  };
  await bastion.setFlag(M, `orderRecords.${facility.id}`, record);
  await bastion.setFlag(M, "turnRecord", {
    mode: "orders",
    eventRolled: false,
    idleTurns: 0,
  });
  const gm = memoryGmState();
  const deps: OrderChangeDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...options.settings }),
    gm,
    messages: () => [card as unknown as ChatMessageDocument],
    kit: orderKit,
    dropRite,
    serial: createSerializer(),
    rollEvent: vi.fn(() => Promise.resolve()),
    onError: vi.fn(),
    userOwns: (userId) => userId === OWNER.id,
  };
  const cancel = (caller = OWNER, extra: object = {}): Promise<GmAnswer> =>
    changeOrder(
      {
        characterUuid: character.uuid,
        how: "cancel",
        facilityId: facility.id,
        ...extra,
      },
      caller,
      deps,
    );
  return { world, character, facility, bastion, card, deps, gm, cancel };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

describe("an owner cancels an open order", () => {
  it("gives the coins back where they came from and clears the room", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const answer = await ctx.cancel();

    // Assert
    expect(answer).toEqual({ ok: true, value: { gold: 15 } });
    expect(ctx.character.system.currency).toMatchObject({ gp: 10 });
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 25 });
    expect(readLedger(ctx.bastion).e1?.status).toBe("refunded");
    expect(recordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.facility.system).toMatchObject({
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null },
    });
  });

  it("marks the order's card cancelled by its owner", async () => {
    const ctx = await setup();

    await ctx.cancel();

    expect(ctx.card.getFlag(M, "cancelled")).toBe(
      `${C}.by {"name":"${ctx.character.name}"} ${C}.gold {"gold":"15"}`,
    );
  });

  it("cancels an entry still awaiting payment, moving no coins", async () => {
    // Arrange
    const ctx = await setup({ entry: awaiting() });

    // Act
    const answer = await ctx.cancel();

    // Assert
    expect(answer).toEqual({ ok: true, value: { gold: 0 } });
    expect(readLedger(ctx.bastion).e1?.status).toBe("cancelled");
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 20 });
  });

  it("deletes the room's mark of a visitor sent away by an attack", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `departed.${ctx.facility.id}`, 1);

    await ctx.cancel();

    expect(ctx.bastion.getFlag(M, "departed")).toEqual({});
  });

  it("deletes a hold the check before an advance left", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `orderHolds.${ctx.facility.id}`, {
      reason: "changed",
      costGp: 15,
    });

    await ctx.cancel();

    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("finds nothing the second time, and refunds once", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.cancel();

    // Act
    const again = await ctx.cancel();

    // Assert
    expect(again).toEqual(refused("missing"));
    expect(ctx.character.system.currency).toMatchObject({ gp: 10 });
  });

  it("is refused once the order is locked", async () => {
    // Arrange
    const ctx = await setup({ record: { lockedAt: 500 } });

    // Act
    const answer = await ctx.cancel();

    // Assert
    expect(answer).toEqual(refused("locked"));
    expect(ctx.facility.system).toMatchObject({ progress: { order: "craft" } });
    expect(readLedger(ctx.bastion).e1?.status).toBe("paid");
  });

  it("is refused when only a GM cancels orders", async () => {
    const ctx = await setup({ settings: { changeOrders: false } });

    expect(await ctx.cancel()).toEqual(refused("gm-only"));
  });

  it("is refused while the owner can't reach the hirelings", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: false,
    });

    expect(await ctx.cancel()).toEqual(refused("away"));
  });

  it("refunds an entry paid before the split was kept into the purse", async () => {
    // Arrange
    const old = transition(awaiting(), "paid", 2, "Actor.hero");
    const ctx = await setup({ entry: old });

    // Act
    await ctx.cancel();

    // Assert
    expect(ctx.character.system.currency).toMatchObject({ gp: 0 });
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 35 });
  });
});

describe("a GM cancels an order", () => {
  it("cancels a locked order with progress, keeping the money by default", async () => {
    // Arrange
    const ctx = await setup({
      record: { lockedAt: 500 },
      system: { progress: { value: 2, max: 10, order: "craft", paid: true } },
    });

    // Act
    const answer = await ctx.cancel(GM);

    // Assert
    expect(answer).toEqual({ ok: true, value: { gold: 0 } });
    expect(readLedger(ctx.bastion).e1?.status).toBe("paid");
    expect(ctx.facility.system).toMatchObject({ progress: { order: "" } });
    expect(ctx.card.getFlag(M, "cancelled")).toBe(`${C}.gm`);
  });

  it("refunds when the GM ticks it", async () => {
    const ctx = await setup({
      record: { lockedAt: 500 },
      system: { progress: { value: 2, max: 10, order: "craft", paid: true } },
    });

    await ctx.cancel(GM, { refund: true });

    expect(readLedger(ctx.bastion).e1?.status).toBe("refunded");
    expect(ctx.character.system.currency).toMatchObject({ gp: 10 });
  });

  it("refunds an order without progress by default, and cancels with the setting off", async () => {
    const ctx = await setup({ settings: { changeOrders: false } });

    expect(await ctx.cancel(GM)).toEqual({ ok: true, value: { gold: 15 } });
  });

  it("can cancel a running order that was never recorded", async () => {
    // Arrange
    const ctx = await setup({ entry: null });
    await ctx.bastion.unsetFlag(M, `orderRecords.${ctx.facility.id}`);

    // Act
    const answer = await ctx.cancel(GM);

    // Assert
    expect(answer).toEqual({ ok: true, value: { gold: 0 } });
    expect(ctx.facility.system).toMatchObject({ progress: { order: "" } });
  });
});

describe("what a cancel puts back, by order", () => {
  it("puts sold livestock back in the facility", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "pasture",
      system: {
        progress: { value: 0, max: 7, order: "trade", paid: false },
        craft: { item: null, quantity: 1 },
        trade: {
          creatures: { value: ["Actor.horse"] },
          pending: {
            operation: "sell",
            creatures: ["Actor.cow"],
            value: 40,
            stocked: false,
          },
        },
      },
      record: {
        order: "trade",
        trade: {
          operation: "sell",
          value: 40,
          creatures: ["Actor.cow"],
          stocked: false,
        },
      },
    });

    // Act
    await ctx.cancel();

    // Assert
    expect(ctx.facility.system).toMatchObject({
      trade: {
        creatures: { value: ["Actor.horse", "Actor.cow"] },
        pending: { operation: null, creatures: [], value: null },
      },
    });
  });

  it("drops a recruit's choice", async () => {
    const ctx = await setup({
      subtype: "menagerie",
      system: { progress: { value: 0, max: 7, order: "recruit" } },
      record: { order: "recruit" },
    });
    await ctx.facility.setFlag(M, "recruit", { kind: "creature" });

    await ctx.cancel();

    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("refunds a Construct Forge's construct as any order, dropping its choice", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "",
      system: {
        identifier: "construct-forge",
        progress: { value: 0, max: 63, order: "recruit", paid: true },
      },
      record: { order: "recruit" },
    });
    await ctx.facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: "Compendium.dnd5e.actors24.Actor.mmShieldGuardian",
      name: "Shield Guardian",
      size: "lg",
      cr: 7,
    });

    // Act
    const answer = await ctx.cancel();

    // Assert
    expect(answer).toEqual({ ok: true, value: { gold: 15 } });
    expect(readLedger(ctx.bastion).e1?.status).toBe("refunded");
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
    expect(ctx.facility.system).toMatchObject({
      progress: { value: 0, max: null, order: "" },
    });
  });

  it("gives a Garden its types from before the Change", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "garden",
      entry: null,
      system: {
        progress: { value: 0, max: 21, order: "change" },
        craft: { item: null, quantity: 1 },
      },
      record: { order: "change" },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["herb"]);
    await ctx.facility.setFlag(M, "gardenBefore", ["food"]);

    // Act
    await ctx.cancel();

    // Assert
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["food"]);
    expect(ctx.facility.getFlag(M, "gardenBefore")).toBeUndefined();
  });

  it("leaves a Garden's types alone when its Change hasn't applied yet", async () => {
    // Arrange: an older Change's types before, and this one still marked
    const ctx = await setup({
      subtype: "garden",
      entry: null,
      system: {
        progress: { value: 0, max: 21, order: "change" },
        craft: { item: null, quantity: 1 },
      },
      record: { order: "change" },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["herb"]);
    await ctx.facility.setFlag(M, "gardenBefore", ["food"]);
    await ctx.facility.setFlag(M, "gardenChange", { slot: 0, type: "poison" });

    // Act
    await ctx.cancel();

    // Assert
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    expect(ctx.facility.getFlag(M, "gardenChange")).toBeUndefined();
    expect(ctx.facility.getFlag(M, "gardenBefore")).toBeUndefined();
  });

  it("takes back a Meditation Chamber's Inner Peace charge", async () => {
    const ctx = await setup({
      subtype: "meditationChamber",
      entry: null,
      system: { progress: { value: 0, max: 7, order: "empower" } },
      record: { order: "empower" },
    });
    await ctx.bastion.setFlag(M, "innerPeace", true);

    await ctx.cancel();

    expect(ctx.bastion.getFlag(M, "innerPeace")).toBeUndefined();
  });

  it("takes a Sanctum's rite off whoever has it", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "sanctum",
      entry: null,
      system: { progress: { value: 0, max: 7, order: "empower" } },
      record: { order: "empower" },
    });
    const rite = {
      id: "fx1",
      getFlag: () => ({
        kind: "rites",
        ownerUuid: ctx.character.uuid,
        facilityId: ctx.facility.id,
      }),
    };
    const drop = vi.fn(() => Promise.resolve());
    Object.assign(ctx.character, {
      effects: [rite],
      deleteEmbeddedDocuments: drop,
    });

    // Act
    await ctx.cancel();

    // Assert
    expect(drop).toHaveBeenCalledWith("ActiveEffect", ["fx1"]);
  });
});

describe("the bastion turn after a cancel", () => {
  it("is undecided again when the order was its only one", async () => {
    const ctx = await setup();

    await ctx.cancel();

    expect(readTurnRecord(ctx.bastion).mode).toBe("undecided");
  });

  it("stays an Orders turn when another order was given in it", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "orderRecords.other", {
      ...recordOf(ctx.bastion, ctx.facility.id),
      turn: 0,
    });

    // Act
    await ctx.cancel();

    // Assert
    expect(readTurnRecord(ctx.bastion).mode).toBe("orders");
  });

  it("stays an Orders turn when the order was given in an earlier one", async () => {
    const ctx = await setup({ record: { turn: 0 } });
    await ctx.gm.update(ctx.bastion.id, { turn: 1 });

    await ctx.cancel(GM);

    expect(readTurnRecord(ctx.bastion).mode).toBe("orders");
  });
});

describe("a cancel's writes", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("clears the room first and writes the books after the bastion's turn work", async () => {
    // Arrange: the bastion's turn queue busy, as a turn's close keeps it
    const ctx = await setup();
    let release = (): void => undefined;
    const held = ctx.deps.serial(
      ctx.bastion.id,
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    // Act
    const answer = ctx.cancel();
    await tick();
    const meanwhile = {
      order: (ctx.facility.system as { progress: { order: string } }).progress
        .order,
      status: readLedger(ctx.bastion).e1?.status,
    };
    release();
    await held;

    // Assert
    expect(meanwhile).toEqual({ order: "", status: "paid" });
    await expect(answer).resolves.toEqual({ ok: true, value: { gold: 15 } });
    expect(readLedger(ctx.bastion).e1?.status).toBe("refunded");
  });

  it("refunds nothing when the room can't be cleared, so the owner can try again", async () => {
    // Arrange
    const ctx = await setup();
    vi.spyOn(ctx.facility, "update").mockRejectedValueOnce(new Error("down"));

    // Act
    const failed = ctx.cancel();

    // Assert
    await expect(failed).rejects.toThrow("down");
    expect(readLedger(ctx.bastion).e1?.status).toBe("paid");
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 20 });
    expect(recordOf(ctx.bastion, ctx.facility.id)).toBeDefined();
    expect(await ctx.cancel()).toEqual({ ok: true, value: { gold: 15 } });
  });
});

describe("a request to change orders", () => {
  it.each([
    ["no object", null],
    ["an unknown change", { how: "burn" }],
    ["a cancel without a facility", { how: "cancel", facilityId: "a b" }],
  ])("refuses %s", async (_label, raw) => {
    const ctx = await setup();
    const payload =
      raw === null ? null : { characterUuid: ctx.character.uuid, ...raw };

    const answer = await changeOrder(payload, OWNER, ctx.deps);

    expect(answer).toEqual(refused("malformed"));
  });

  it("refuses a caller who doesn't own the character, and an unknown one", async () => {
    const ctx = await setup();
    const stranger = { id: "player2", isGM: false };

    expect(await ctx.cancel(stranger)).toEqual(refused("forbidden"));
    expect(
      await changeOrder(
        { characterUuid: "Actor.other", how: "cancel", facilityId: "f1" },
        OWNER,
        ctx.deps,
      ),
    ).toEqual(refused("missing"));
    expect(recordOf(ctx.bastion, ctx.facility.id)).toBeDefined();
  });

  it("finds no facility by an id the character doesn't have", async () => {
    const ctx = await setup();

    expect(await ctx.cancel(OWNER, { facilityId: "nope" })).toEqual(
      refused("missing"),
    );
  });
});

describe("locking and unlocking orders", () => {
  const change = (ctx: Ctx, how: string, caller = GM) =>
    changeOrder({ characterUuid: ctx.character.uuid, how }, caller, ctx.deps);

  it("locks every open order at the world's time, leaving locked ones", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "orderRecords.other", {
      ...recordOf(ctx.bastion, ctx.facility.id),
      lockedAt: 10,
    });
    ctx.world.time = 900;

    // Act
    const answer = await change(ctx, "lock");

    // Assert
    expect(answer).toEqual({ ok: true, value: { count: 1, maintain: false } });
    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBe(900);
    expect(recordOf(ctx.bastion, "other")?.lockedAt).toBe(10);
  });

  it("unlocks every locked order, so the owner can change them again", async () => {
    // Arrange
    const ctx = await setup({ record: { lockedAt: 500 } });

    // Act
    const answer = await change(ctx, "unlock");

    // Assert
    expect(answer).toEqual({ ok: true, value: { count: 1, maintain: false } });
    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBe(undefined);
    expect(await ctx.cancel()).toMatchObject({ ok: true });
  });

  it("writes nothing when there is nothing to lock", async () => {
    const ctx = await setup({ record: { lockedAt: 500 } });
    const before = ctx.bastion.updates.length;

    expect(await change(ctx, "lock")).toEqual({
      ok: true,
      value: { count: 0, maintain: false },
    });
    expect(ctx.bastion.updates).toHaveLength(before);
  });

  it("lets only a GM lock or unlock", async () => {
    const ctx = await setup();

    expect(await change(ctx, "lock", OWNER)).toEqual(refused("forbidden"));
    expect(await change(ctx, "unlock", OWNER)).toEqual(refused("forbidden"));
    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBe(undefined);
  });
});
