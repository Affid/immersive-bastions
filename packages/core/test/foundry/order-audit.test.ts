import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import { readLedger } from "../../src/foundry/flags.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  auditBastion,
  holdAction,
  type AuditDeps,
} from "../../src/foundry/order-audit.ts";
import {
  awaitsPayment,
  holdOf,
  orderRecordOf,
  setHold,
  setLocked,
  setOrderRecord,
} from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  coldCompendium,
  ensureStorage,
  fakeWorld,
  removeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.items.Item.sword";
const GM: Caller = { id: "gm1", isGM: true };

async function setup(progress: object = { order: "craft", max: 10 }) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: null, order: "", paid: false, ...progress },
    craft: { item: SWORD, quantity: 1 },
    size: "roomy",
  });
  world.documents.set(character.uuid, character);
  world.documents.set(SWORD, {
    type: "weapon",
    system: { rarity: "uncommon", properties: ["mgc"] },
  });
  const bastion = await ensureStorage(world, character);
  const craftCost = vi.fn(() => Promise.resolve({ gold: 200, days: 10 }));
  const deps: AuditDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    lookups: {
      craftCost,
      livestockWorth: () => Promise.resolve(0),
      facilitySizes: () => [],
      orderDays: () => undefined,
    },
    categoryOf: () => "armaments",
    gmIds: () => ["gm1"],
    onError: vi.fn(),
  };
  return { world, character, facility, bastion, deps, craftCost };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const ROOM_NOW = {
  order: "craft",
  days: 10,
  craftItem: SWORD,
  quantity: 1,
  buildingSize: null,
  size: "roomy",
  special: true,
  trade: null,
};

async function recorded(ctx: Ctx): Promise<void> {
  await setOrderRecord(
    ctx.bastion,
    ctx.facility.id,
    recordFor(ROOM_NOW, {
      entryId: "e1",
      costGp: 200,
      recruit: null,
      issuedAt: 0,
      by: "u1",
    }),
  );
}

describe("auditBastion", () => {
  it("passes a room that runs what was recorded, without pricing it", async () => {
    const ctx = await setup();
    await recorded(ctx);
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.craftCost).not.toHaveBeenCalled();
  });

  it("holds a costly order nobody recorded, and tells the GMs", async () => {
    const ctx = await setup();
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toEqual({
      reason: "unrecorded",
      costGp: 200,
      at: 1000,
    });
    expect(ctx.world.messages[0]).toMatchObject({
      whisper: ["gm1"],
      flags: {
        "immersive-bastions": { card: "hold", facilityId: ctx.facility.id },
      },
    });
  });

  it("holds without a card when told to keep quiet", async () => {
    const ctx = await setup();
    await auditBastion(ctx.character, { ...ctx.deps, quiet: true });
    expect(holdOf(ctx.bastion, ctx.facility.id)?.reason).toBe("unrecorded");
    expect(ctx.world.messages).toHaveLength(0);
  });

  it("holds an order changed since it was recorded", async () => {
    const ctx = await setup();
    await recorded(ctx);
    ctx.world.documents.set("Item.other", {
      type: "weapon",
      system: { rarity: "uncommon", properties: ["mgc"] },
    });
    await ctx.facility.update({ "system.craft.item": "Item.other" });
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)?.reason).toBe("changed");
  });

  it("holds a craft the limits refuse", async () => {
    const ctx = await setup();
    ctx.world.documents.set(SWORD, {
      type: "weapon",
      system: { rarity: "legendary", properties: ["mgc"] },
    });
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)?.reason).toBe("caps");
  });

  it("judges a compendium craft once loaded, not by its bare index entry", async () => {
    // Arrange: at the GM's login the sword isn't loaded yet
    const ctx = await setup();
    const deps = { ...ctx.deps, port: coldCompendium(ctx.world.port, SWORD) };
    // Act
    await auditBastion(ctx.character, deps);
    // Assert: never recorded, not refused by the limits
    expect(holdOf(ctx.bastion, ctx.facility.id)?.reason).toBe("unrecorded");
  });

  it("records a free order quietly", async () => {
    const ctx = await setup({ order: "research", max: 7 });
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      order: "research",
      entryId: null,
      costGp: 0,
    });
    expect(ctx.world.messages).toEqual([]);
  });

  it("charges Inner Peace for a Meditation Chamber's Empower order recorded late", async () => {
    // Arrange: issued with no GM online, found before the advance
    const ctx = await setup({ order: "empower", max: 7 });
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "meditationChamber" },
    });

    // Act
    await auditBastion(ctx.character, ctx.deps);

    // Assert
    expect(ctx.bastion.getFlag(M, "innerPeace")).toBe(true);
  });

  it("marks the turn's travel for a helm's Travel recorded late", async () => {
    // Arrange: issued with no GM online, found before the advance
    const ctx = await setup({ order: "empower", max: 7 });
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "" },
      "system.identifier": "orien-helm",
    });

    // Act
    await auditBastion(ctx.character, ctx.deps);

    // Assert
    expect(ctx.bastion.getFlag(M, "turnRecord")).toMatchObject({
      mode: "orders",
      travel: true,
    });
  });

  it("caps an unrecorded livestock sale at the creatures' worth", async () => {
    // Arrange: a sale typed far above what the livestock is worth
    const ctx = await setup({ order: "trade", max: 7 });
    const sale = { operation: "sell", creatures: ["Actor.cow"] };
    await ctx.facility.update({
      "system.trade": { pending: { ...sale, value: 900, stocked: false } },
    });
    const deps = {
      ...ctx.deps,
      lookups: {
        ...ctx.deps.lookups,
        livestockWorth: () => Promise.resolve(40),
      },
    };

    // Act
    await auditBastion(ctx.character, deps);

    // Assert
    expect(ctx.facility.system.trade).toMatchObject({
      pending: { value: 40 },
    });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.trade).toMatchObject({
      ...sale,
      value: 40,
    });
    // The capped sale is what the next check compares, and it matches.
    await auditBastion(ctx.character, deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("leaves a sale at or below the creatures' worth as it is", async () => {
    const ctx = await setup({ order: "trade", max: 7 });
    await ctx.facility.update({
      "system.trade": {
        pending: {
          operation: "sell",
          creatures: ["Actor.cow"],
          value: 30,
          stocked: false,
        },
      },
    });
    const deps = {
      ...ctx.deps,
      lookups: {
        ...ctx.deps.lookups,
        livestockWorth: () => Promise.resolve(40),
      },
    };

    await auditBastion(ctx.character, deps);

    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.trade?.value).toBe(30);
    expect(ctx.facility.updates).toHaveLength(1);
  });

  it("leaves a held room as it is", async () => {
    const ctx = await setup();
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "changed",
      costGp: 5,
      at: 1,
    });
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)?.costGp).toBe(5);
    expect(ctx.world.messages).toEqual([]);
  });

  it("forgets the record and hold of an idle room", async () => {
    const ctx = await setup({ order: "", max: null });
    await recorded(ctx);
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "changed",
      costGp: 5,
      at: 1,
    });
    await auditBastion(ctx.character, ctx.deps);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("holds a room whose check throws, tells of it, and checks the next", async () => {
    // Arrange: two rooms run unrecorded crafts; the first price fails
    const ctx = await setup();
    const second = ctx.character.addItem({
      name: "Second smithy",
      type: "facility",
      system: structuredClone(ctx.facility.system),
    });
    ctx.craftCost.mockRejectedValueOnce(new Error("no table"));

    // Act
    await auditBastion(ctx.character, ctx.deps);

    // Assert
    expect(holdOf(ctx.bastion, ctx.facility.id)).toEqual({
      reason: "failed",
      costGp: 0,
      at: 1000,
    });
    expect(holdOf(ctx.bastion, second.id)?.costGp).toBe(200);
    expect(ctx.deps.onError).toHaveBeenCalledWith(new Error("no table"));
  });

  it("goes on when even the hold of a failed room fails", async () => {
    const ctx = await setup();
    ctx.craftCost.mockRejectedValueOnce(new Error("no table"));
    ctx.bastion.setFlag = () => Promise.reject(new Error("no write"));

    await expect(
      auditBastion(ctx.character, ctx.deps),
    ).resolves.toBeUndefined();

    expect(ctx.deps.onError).toHaveBeenCalledWith(new Error("no write"));
  });

  it("does nothing without a bastion", async () => {
    const ctx = await setup();
    removeActor(ctx.world, ctx.bastion);
    await auditBastion(ctx.character, ctx.deps);
    expect(ctx.world.messages).toEqual([]);
  });
});

describe("holdAction", () => {
  async function held(ctx: Ctx): Promise<void> {
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unrecorded",
      costGp: 200,
      at: 1,
    });
  }

  async function resolve(
    ctx: Ctx,
    how: string,
    caller: Caller = GM,
    extra: object = {},
  ): Promise<GmAnswer> {
    const raw = {
      characterUuid: ctx.character.uuid,
      facilityId: ctx.facility.id,
      how,
      ...extra,
    };
    const prepared = holdAction(ctx.deps)(raw, caller);
    return "run" in prepared ? prepared.run() : prepared;
  }

  it("accepts: records the order at the rules' price, to be paid", async () => {
    const ctx = await setup();
    await held(ctx);
    expect(await resolve(ctx, "accept")).toEqual({
      ok: true,
      value: "accepted",
    });
    const [entry] = Object.values(readLedger(ctx.bastion));
    expect(entry).toMatchObject({ amountGp: 200, status: "awaiting" });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.entryId).toBe(
      entry?.id,
    );
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.world.messages[0]).toMatchObject({
      flags: { "immersive-bastions": { card: "awaiting" } },
    });
  });

  it("accepts a free order without a ledger entry", async () => {
    const ctx = await setup({ order: "research", max: 7 });
    await held(ctx);
    await resolve(ctx, "accept");
    expect(readLedger(ctx.bastion)).toEqual({});
    expect(ctx.world.messages).toEqual([]);
  });

  it("resets: clears the room's order and the hold", async () => {
    const ctx = await setup();
    await held(ctx);
    expect(await resolve(ctx, "reset")).toEqual({ ok: true, value: "reset" });
    expect(ctx.facility.system.progress).toMatchObject({
      order: "",
      max: null,
    });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  /** The room's earlier order entries: one awaiting, one locked. */
  async function earlierEntries(ctx: Ctx): Promise<void> {
    const base = {
      facilityId: ctx.facility.id,
      source: "order" as const,
      order: "craft",
      amountGp: 50,
      createdAt: 1,
    };
    await ctx.bastion.update({
      "flags.immersive-bastions.ledger": {
        old1: createEntry({ ...base, id: "old1", status: "awaiting" }),
        old2: createEntry({ ...base, id: "old2", status: "locked" }),
        up: createEntry({
          ...base,
          id: "up",
          source: "upkeep",
          status: "awaiting",
        }),
      },
    });
  }

  it.each(["accept", "reset"])(
    "%s waives the room's earlier open order entries",
    async (how) => {
      const ctx = await setup();
      await held(ctx);
      await earlierEntries(ctx);

      await resolve(ctx, how);

      const ledger = readLedger(ctx.bastion);
      expect(ledger.old1).toMatchObject({ status: "waived", resolvedAt: 1000 });
      expect(ledger.old2).toMatchObject({ status: "waived", resolvedAt: 1000 });
      expect(ledger.up?.status).toBe("awaiting");
      expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(
        how === "accept",
      );
    },
  );

  it("leaves the entry that locked results still wait on", async () => {
    const ctx = await setup();
    await held(ctx);
    await earlierEntries(ctx);
    await setLocked(ctx.bastion, ctx.facility.id, {
      items: [],
      ledgerId: "old2",
      completedAt: 1,
    });

    await resolve(ctx, "reset");

    expect(readLedger(ctx.bastion).old2?.status).toBe("locked");
    expect(readLedger(ctx.bastion).old1?.status).toBe("waived");
  });

  it("queues under the character", async () => {
    const ctx = await setup();
    await held(ctx);
    const raw = {
      characterUuid: ctx.character.uuid,
      facilityId: ctx.facility.id,
      how: "reset",
    };
    const prepared = holdAction(ctx.deps)(raw, GM);
    expect("key" in prepared && prepared.key).toBe(ctx.character.uuid);
  });

  it("is a GM's only", async () => {
    const ctx = await setup();
    await held(ctx);
    expect(await resolve(ctx, "accept", { id: "p1", isGM: false })).toEqual(
      refused("forbidden"),
    );
  });

  it("refuses a malformed request or a room that isn't held", async () => {
    const ctx = await setup();
    expect(await resolve(ctx, "keep")).toEqual(refused("malformed"));
    expect(await resolve(ctx, "accept", GM, { facilityId: "a.b" })).toEqual(
      refused("malformed"),
    );
    expect(
      await resolve(ctx, "accept", GM, { characterUuid: "Actor.gone" }),
    ).toEqual(refused("missing"));
    expect(await resolve(ctx, "accept")).toEqual(refused("missing"));
  });
});

describe("research recorded late", () => {
  it("copies the owner's note when the check records it", async () => {
    // Arrange: issued with no GM online, found before the advance
    const ctx = await setup({ order: "research", max: 7 });
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "archive" },
    });
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "The Hand of Vecna",
    });

    // Act
    await auditBastion(ctx.character, ctx.deps);

    // Assert
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.note).toEqual({
      kind: "lore",
      topic: "The Hand of Vecna",
    });
    expect(ctx.facility.getFlag(M, "researchNote")).toBeUndefined();
  });

  it("clears a Gaming Hall's Fully Stock deal when it records it", async () => {
    // Arrange
    const ctx = await setup({ order: "trade", max: 7 });
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "gamingHall" },
      "system.trade": {
        pending: {
          operation: "buy",
          stocked: true,
          value: null,
          creatures: [],
        },
      },
    });

    // Act
    await auditBastion(ctx.character, ctx.deps);

    // Assert
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.trade).toMatchObject({
      operation: null,
      stocked: false,
    });
  });
});

describe("items no tool list knows (M6 part 4)", () => {
  const WIDGET = "Item.widget";

  async function unlisted(): Promise<Ctx> {
    const ctx = await setup();
    await ctx.facility.update({ "system.craft.item": WIDGET });
    ctx.world.documents.set(WIDGET, {
      type: "loot",
      uuid: WIDGET,
      system: { identifier: "widget", type: { value: "gear" } },
    });
    return ctx;
  }

  async function accept(ctx: Ctx): Promise<GmAnswer> {
    const raw = {
      characterUuid: ctx.character.uuid,
      facilityId: ctx.facility.id,
      how: "accept",
    };
    const prepared = holdAction(ctx.deps)(raw, GM);
    return "run" in prepared ? prepared.run() : prepared;
  }

  it("holds the room for the GM before an advance, with its item", async () => {
    const ctx = await unlisted();
    await auditBastion(ctx.character, ctx.deps);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      reason: "unlisted",
      costGp: 200,
      craftItem: WIDGET,
    });
  });

  it("refuses an Accept once the room crafts another item", async () => {
    const ctx = await unlisted();
    const remember = vi.fn(() => Promise.resolve());
    ctx.deps = { ...ctx.deps, remember };
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unlisted",
      costGp: 200,
      at: 1,
      craftItem: "Item.other",
    });
    expect(await accept(ctx)).toEqual({ ok: true, value: "item-changed" });
    expect(remember).not.toHaveBeenCalled();
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeDefined();
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("refuses an Accept the crafting limits refuse now", async () => {
    const ctx = await unlisted();
    ctx.world.documents.set(WIDGET, {
      type: "consumable",
      uuid: WIDGET,
      system: { identifier: "rope", type: { value: "trinket" } },
    });
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unlisted",
      costGp: 200,
      at: 1,
      craftItem: WIDGET,
    });
    expect(await accept(ctx)).toEqual({ ok: true, value: "caps-now" });
  });

  it("remembers the item for rooms of the type when a GM accepts", async () => {
    const ctx = await unlisted();
    const remember = vi.fn(() => Promise.resolve());
    const deps = { ...ctx.deps, remember };
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unlisted",
      costGp: 200,
      at: 1,
      craftItem: WIDGET,
    });
    const prepared = holdAction(deps)(
      {
        characterUuid: ctx.character.uuid,
        facilityId: ctx.facility.id,
        how: "accept",
      },
      GM,
    );
    const answer = "run" in prepared ? await prepared.run() : prepared;
    expect(answer).toEqual({ ok: true, value: "accepted" });
    expect(remember).toHaveBeenCalledWith("id:widget", "smithy");
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      craftItem: WIDGET,
    });
  });

  it("accepts an unlisted item its client hasn't loaded yet", async () => {
    // Arrange
    const ctx = await unlisted();
    ctx.world.documents.set(WIDGET, {
      type: "loot",
      uuid: WIDGET,
      system: { identifier: "widget", type: { value: "gear" } },
    });
    ctx.deps = { ...ctx.deps, port: coldCompendium(ctx.world.port, WIDGET) };
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unlisted",
      costGp: 200,
      at: 1,
      craftItem: WIDGET,
    });
    // Act and assert
    expect(await accept(ctx)).toEqual({ ok: true, value: "accepted" });
  });

  it("remembers nothing when accepting another kind of hold", async () => {
    const ctx = await unlisted();
    const remember = vi.fn(() => Promise.resolve());
    ctx.deps = { ...ctx.deps, remember };
    await setHold(ctx.bastion, ctx.facility.id, {
      reason: "unrecorded",
      costGp: 200,
      at: 1,
    });
    await accept(ctx);
    expect(remember).not.toHaveBeenCalled();
  });
});

describe("a harvest found before an advance (M6 part 4)", () => {
  it("is recorded at the rules' number, whatever was typed", async () => {
    const ctx = await setup({ order: "harvest", max: 7 });
    await ctx.facility.update({
      "system.type.subtype": "garden",
      "system.craft": { item: "Item.rations", quantity: 9999 },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    ctx.world.documents.set("Item.rations", {
      type: "consumable",
      system: { identifier: "rations", type: { value: "food" } },
    });
    await auditBastion(ctx.character, ctx.deps);
    expect(ctx.facility.system.craft).toMatchObject({ quantity: 100 });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      quantity: 100,
    });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });
});
