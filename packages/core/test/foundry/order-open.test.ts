import { describe, expect, it } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { recordFor, type OrderRecord } from "../../src/domain/order-record.ts";
import {
  mayCancel,
  mayChange,
  orderCardState,
  orderLines,
  orderStates,
  type OrderLine,
} from "../../src/foundry/order-open.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.items.Item.sword";

const record = (extra: Partial<OrderRecord> = {}): OrderRecord => ({
  ...recordFor(
    {
      order: "craft",
      days: 10,
      craftItem: SWORD,
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      special: true,
      trade: null,
    },
    {
      entryId: "e1",
      costGp: 15,
      recruit: null,
      issuedAt: 1,
      by: "player1",
    },
  ),
  ...extra,
});

async function setup(system: object = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: 10, order: "craft", paid: true },
    craft: { item: SWORD, quantity: 1 },
    ...system,
  });
  world.documents.set(SWORD, { name: "Longsword" });
  const bastion = await ensureStorage(world, character);
  return { world, character, facility, bastion };
}

describe("orderLines", () => {
  it("reads a running order as open while its record isn't locked", async () => {
    // Arrange
    const ctx = await setup();
    const entry = createEntry({
      id: "e1",
      facilityId: ctx.facility.id,
      source: "order",
      order: "craft",
      amountGp: 15,
      status: "awaiting",
      createdAt: 1,
    });
    await ctx.bastion.setFlag(M, "ledger.e1", entry);
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, record());

    // Act
    const lines = orderLines(ctx.character, ctx.bastion, ctx.world.port);

    // Assert
    expect(lines).toEqual([
      {
        facilityId: ctx.facility.id,
        room: ctx.facility.name,
        order: "craft",
        item: "Longsword",
        done: 0,
        max: 10,
        open: true,
        entry,
      },
    ]);
  });

  it("reads a locked record, or none, as locked", async () => {
    const ctx = await setup();
    const none = orderLines(ctx.character, ctx.bastion, ctx.world.port);
    await ctx.bastion.setFlag(
      M,
      `orderRecords.${ctx.facility.id}`,
      record({ lockedAt: 5 }),
    );

    const locked = orderLines(ctx.character, ctx.bastion, ctx.world.port);

    expect(none[0]?.open).toBe(false);
    expect(locked[0]?.open).toBe(false);
  });

  it("reads an order with progress as locked, whatever its record says", async () => {
    const ctx = await setup({
      progress: { value: 2, max: 10, order: "craft", paid: true },
    });
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, record());

    expect(
      orderLines(ctx.character, ctx.bastion, ctx.world.port)[0],
    ).toMatchObject({ open: false, done: 2 });
  });

  it("leaves out rooms with no running order", async () => {
    const ctx = await setup({
      progress: { value: 0, max: null, order: "", paid: false },
    });

    expect(orderLines(ctx.character, ctx.bastion, ctx.world.port)).toEqual([]);
  });

  it("reads orders without a bastion as locked, with no entry", async () => {
    const ctx = await setup({ craft: { item: null, quantity: 1 } });

    const lines = orderLines(ctx.character, undefined, ctx.world.port);

    expect(lines[0]).toMatchObject({ open: false, item: "" });
    expect(lines[0]).not.toHaveProperty("entry");
  });
});

describe("mayCancel and mayChange", () => {
  const line = (open: boolean) => ({ open }) as OrderLine;
  const owner = { isGM: false, canManage: true, changeOrders: true };

  it("lets the owner cancel and change an open order", () => {
    expect(mayCancel(line(true), owner)).toBe(true);
    expect(mayChange(line(true), owner)).toBe(true);
  });

  it("refuses the owner a locked order, or any with the setting off", () => {
    expect(mayCancel(line(false), owner)).toBe(false);
    expect(mayCancel(line(true), { ...owner, changeOrders: false })).toBe(
      false,
    );
    expect(mayCancel(line(true), { ...owner, canManage: false })).toBe(false);
  });

  it("lets a GM cancel any order, and change only an open one", () => {
    const gm = { isGM: true, canManage: true, changeOrders: false };

    expect(mayCancel(line(false), gm)).toBe(true);
    expect(mayChange(line(false), gm)).toBe(false);
    expect(mayChange(line(true), gm)).toBe(true);
  });
});

describe("orderCardState", () => {
  const line = (open: boolean) => ({ open }) as OrderLine;
  const owner = { isGM: false, canManage: true, changeOrders: true };
  const gm = { isGM: true, canManage: true, changeOrders: true };

  it("gives the owner the badge, the line and both buttons while open", () => {
    expect(orderCardState(line(true), owner, true)).toEqual({
      badge: "open",
      note: "calendar",
      cancel: true,
      change: true,
    });
    expect(orderCardState(line(true), owner, false)?.note).toBe("manual");
  });

  it("tells the owner a locked order is locked, with no buttons", () => {
    expect(orderCardState(line(false), owner, true)).toEqual({
      badge: "locked",
      note: "locked",
      cancel: false,
      change: false,
    });
  });

  it("gives a GM Cancel and the badge, without the owner's line", () => {
    expect(orderCardState(line(false), gm, true)).toEqual({
      badge: "locked",
      cancel: true,
      change: false,
    });
  });

  it("shows nothing to the owner with the setting off; Cancel to a GM", () => {
    const off = { changeOrders: false };

    expect(orderCardState(line(true), { ...owner, ...off }, true)).toBe(
      undefined,
    );
    expect(orderCardState(line(true), { ...gm, ...off }, true)).toEqual({
      cancel: true,
      change: true,
    });
  });
});

describe("orderStates", () => {
  it("maps each running order's state by its facility", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, record());

    const states = orderStates(ctx.character, ctx.bastion, {
      port: ctx.world.port,
      isGM: () => false,
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
    });

    expect(states.get(ctx.facility.id)).toMatchObject({
      badge: "open",
      cancel: true,
    });
  });
});
