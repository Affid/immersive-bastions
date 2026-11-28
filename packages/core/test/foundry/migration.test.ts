import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { SCHEMA_VERSION } from "../../src/foundry/flags.ts";
import {
  migrateBastions,
  type MigrationDeps,
} from "../../src/foundry/migration.ts";
import {
  lockedOf,
  orderRecordOf,
  pendingOf,
} from "../../src/foundry/room-store.ts";
import { readPlan } from "../../src/foundry/week-plan-store.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.items.Item.sword";

/** A world written the schema 1 way. */
async function oldWorld(progress: object = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 2, max: 10, order: "craft", paid: true, ...progress },
    craft: { item: SWORD, quantity: 1 },
  });
  const bastion = await ensureStorage(world, character);
  await bastion.update({
    ownership: { default: 0, player1: 3 },
    [`flags.${M}.schemaVersion`]: 1,
  });
  const deps: MigrationDeps = {
    port: world.port,
    gmIds: () => ["gm1"],
    onError: vi.fn(),
  };
  return { world, character, facility, bastion, deps };
}

const BATCH = {
  items: [{ uuid: SWORD, quantity: 1 }],
  ledgerId: "e1",
  completedAt: 5,
};

const PENDING = {
  k1: {
    order: "craft",
    items: [{ uuid: SWORD, quantity: 1 }],
    gold: 0,
    completedAt: 5,
    before: { value: 9, max: 10, order: "craft" },
    confirmed: true,
    delivered: 0,
  },
};

describe("migrateBastions", () => {
  it("makes the owners Observers and marks the bastion migrated", async () => {
    const ctx = await oldWorld();
    await migrateBastions([ctx.character], ctx.deps);
    expect(ctx.bastion.ownership).toMatchObject({ player1: 2 });
    expect(ctx.bastion.getFlag(M, "schemaVersion")).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(2);
  });

  it("moves locked results and deliveries to the bastion", async () => {
    const ctx = await oldWorld();
    await ctx.facility.setFlag(M, "lockedBatch", BATCH);
    await ctx.facility.setFlag(M, "pendingDeliveries", PENDING);
    await ctx.facility.setFlag(M, "awaitingPayment", true);

    await migrateBastions([ctx.character], ctx.deps);

    expect(lockedOf(ctx.bastion, ctx.facility.id)).toEqual(BATCH);
    expect(pendingOf(ctx.bastion, ctx.facility.id)).toEqual([
      { key: "k1", ...PENDING.k1 },
    ]);
    expect(ctx.facility.getFlag(M, "lockedBatch")).toBeUndefined();
    expect(ctx.facility.getFlag(M, "pendingDeliveries")).toBeUndefined();
    expect(ctx.facility.getFlag(M, "awaitingPayment")).toBeUndefined();
  });

  it("moves the week plan to the character", async () => {
    const ctx = await oldWorld();
    const room = { queue: [], repeat: [] };
    await ctx.bastion.setFlag(M, `weekPlan.${ctx.facility.id}`, room);

    await migrateBastions([ctx.character], ctx.deps);

    expect(ctx.character.getFlag(M, `weekPlan.${ctx.facility.id}`)).toEqual(
      room,
    );
    expect(ctx.bastion.getFlag(M, "weekPlan")).toBeUndefined();
    expect(readPlan(ctx.character).dropped).toBe(0);
  });

  it("accepts a running order as it is, with its ledger entry", async () => {
    const ctx = await oldWorld();
    await ctx.bastion.setFlag(
      M,
      "ledger.e1",
      createEntry({
        id: "e1",
        facilityId: ctx.facility.id,
        source: "order",
        order: "craft",
        amountGp: 200,
        status: "awaiting",
        createdAt: 40,
      }),
    );

    await migrateBastions([ctx.character], ctx.deps);

    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      order: "craft",
      craftItem: SWORD,
      days: 10,
      entryId: "e1",
      costGp: 200,
      issuedAt: 40,
    });
  });

  it("accepts a running order without an entry as already settled", async () => {
    const ctx = await oldWorld();
    await migrateBastions([ctx.character], ctx.deps);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      entryId: null,
      costGp: 0,
    });
  });

  it("copies a Menagerie recruit's choice into its record once", async () => {
    const ctx = await oldWorld({ order: "recruit", max: 7 });
    const choice = { kind: "lieutenant" };
    await ctx.facility.setFlag(M, "recruit", choice);
    await migrateBastions([ctx.character], ctx.deps);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.recruit).toEqual(
      choice,
    );
  });

  it("keeps no record for an idle room", async () => {
    const ctx = await oldWorld({ order: "", max: null });
    await migrateBastions([ctx.character], ctx.deps);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("tells the GMs once what moved, and nothing the next time", async () => {
    const ctx = await oldWorld();
    await migrateBastions([ctx.character], ctx.deps);
    await migrateBastions([ctx.character], ctx.deps);
    expect(ctx.world.messages).toHaveLength(1);
    expect(ctx.world.messages[0]).toMatchObject({ whisper: ["gm1"] });
  });

  it("goes on with the next bastion when one fails", async () => {
    const ctx = await oldWorld();
    const second = characterWithFacility(ctx.world);
    const other = await ensureStorage(ctx.world, second.character);
    await other.update({ [`flags.${M}.schemaVersion`]: 1 });
    ctx.bastion.update = () => Promise.reject(new Error("no"));

    await migrateBastions([ctx.character, second.character], ctx.deps);

    expect(ctx.deps.onError).toHaveBeenCalled();
    expect(other.getFlag(M, "schemaVersion")).toBe(2);
  });
});
