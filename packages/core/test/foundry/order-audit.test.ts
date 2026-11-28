import { describe, expect, it, vi } from "vitest";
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
  holdOf,
  orderRecordOf,
  setHold,
  setOrderRecord,
} from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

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

  it("does nothing without a bastion", async () => {
    const ctx = await setup();
    await ctx.character.setFlag("immersive-bastions", "bastionActor", "gone");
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
