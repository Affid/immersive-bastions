import { describe, expect, it } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import { FLAG } from "../../src/foundry/flags.ts";
import {
  awaitsPayment,
  bastionOfRoom,
  clearLocked,
  clearOrderRecord,
  clearPending,
  lockedOf,
  orderRecordOf,
  pendingOf,
  roomHold,
  setLocked,
  setOrderRecord,
  setPending,
  setPendingField,
} from "../../src/foundry/room-store.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  return { world, character, facility, bastion };
}

const entry = (status: "awaiting" | "locked", source = "order" as const) =>
  createEntry({
    id: `e${status}`,
    facilityId: "fac",
    source,
    order: "craft",
    amountGp: 10,
    status,
    createdAt: 0,
  });

const PENDING = {
  key: "k1",
  order: "craft",
  items: [{ uuid: "Item.sword", quantity: 1 }],
  gold: 0,
  completedAt: 5,
  before: { value: 1, max: 2, order: "craft" },
  confirmed: false,
  delivered: 0,
};

describe("bastionOfRoom", () => {
  it("finds the bastion of the facility's character", async () => {
    const { world, facility, bastion } = await setup();
    expect(bastionOfRoom(facility as unknown as FacilityItem, world.port)).toBe(
      bastion,
    );
  });

  it("finds none for a facility without a character", () => {
    const world = fakeWorld();
    const loose = { parent: null } as unknown as FacilityItem;
    expect(bastionOfRoom(loose, world.port)).toBeUndefined();
  });
});

describe("awaitsPayment", () => {
  it("is true while the room's order entry waits for payment", async () => {
    const { bastion } = await setup();
    await bastion.setFlag(M, `${FLAG.ledger}.eawaiting`, entry("awaiting"));
    expect(awaitsPayment(bastion, "fac")).toBe(true);
    expect(awaitsPayment(bastion, "other")).toBe(false);
  });

  it("ignores entries that aren't an order's, or aren't awaiting", async () => {
    const { bastion } = await setup();
    await bastion.setFlag(M, `${FLAG.ledger}.elocked`, entry("locked"));
    const bribe = { ...entry("awaiting"), id: "b", source: "bribe" };
    await bastion.setFlag(M, `${FLAG.ledger}.b`, bribe);
    expect(awaitsPayment(bastion, "fac")).toBe(false);
  });

  it("is false without a bastion", () => {
    expect(awaitsPayment(undefined, "fac")).toBe(false);
  });
});

describe("locked results", () => {
  it("are kept on the bastion per room and cleared", async () => {
    const { bastion } = await setup();
    const batch = { items: PENDING.items, ledgerId: "e1", completedAt: 3 };
    await setLocked(bastion, "fac", batch);
    expect(lockedOf(bastion, "fac")).toEqual(batch);
    expect(lockedOf(bastion, "other")).toBeUndefined();
    await clearLocked(bastion, "fac");
    expect(lockedOf(bastion, "fac")).toBeUndefined();
  });

  it("are refused when malformed", async () => {
    const { bastion } = await setup();
    await bastion.setFlag(M, `${FLAG.lockedResults}.fac`, { items: [] });
    expect(lockedOf(bastion, "fac")).toBeUndefined();
    expect(lockedOf(undefined, "fac")).toBeUndefined();
  });
});

describe("deliveries in progress", () => {
  it("are kept on the bastion per room and key", async () => {
    const { bastion } = await setup();
    await setPending(bastion, "fac", PENDING);
    expect(pendingOf(bastion, "fac")).toEqual([PENDING]);
    await setPendingField(bastion, "fac", "k1", "delivered", 1);
    expect(pendingOf(bastion, "fac")[0]?.delivered).toBe(1);
    await clearPending(bastion, "fac", "k1");
    expect(pendingOf(bastion, "fac")).toEqual([]);
    expect(pendingOf(undefined, "fac")).toEqual([]);
  });

  it("cap the gold a record can carry", async () => {
    const { bastion } = await setup();
    await setPending(bastion, "fac", { ...PENDING, gold: 1e15 });
    expect(pendingOf(bastion, "fac")[0]?.gold).toBe(10_000_000);
  });
});

describe("order records", () => {
  const record = recordFor(
    {
      order: "craft",
      days: 5,
      craftItem: "Item.sword",
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      special: true,
      trade: null,
    },
    { entryId: "e1", costGp: 7, recruit: null, issuedAt: 0, by: "u1" },
  );

  it("are kept on the bastion per room and cleared", async () => {
    const { bastion } = await setup();
    await setOrderRecord(bastion, "fac", record);
    expect(orderRecordOf(bastion, "fac")).toEqual(record);
    await clearOrderRecord(bastion, "fac");
    expect(orderRecordOf(bastion, "fac")).toBeUndefined();
    expect(orderRecordOf(undefined, "fac")).toBeUndefined();
  });
});

describe("roomHold", () => {
  it("reads what holds a room in one go", async () => {
    const { world, facility, bastion } = await setup();
    const real = facility as unknown as FacilityItem;
    expect(roomHold(real, world.port)).toEqual({
      awaitingPayment: false,
      held: false,
      locked: undefined,
      pending: [],
    });
    const waiting = { ...entry("awaiting"), facilityId: facility.id };
    await bastion.setFlag(M, `${FLAG.ledger}.w`, waiting);
    await setPending(bastion, facility.id, PENDING);
    expect(roomHold(real, world.port)).toMatchObject({
      awaitingPayment: true,
      pending: [PENDING],
    });
  });
});
