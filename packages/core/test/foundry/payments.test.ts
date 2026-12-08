import { describe, expect, it, vi } from "vitest";
import { createEntry, type LedgerEntry } from "../../src/domain/ledger.ts";
import { EMPTY_COINS } from "../../src/domain/money.ts";
import {
  applyPayment,
  availableCopper,
  forfeitEntry,
  payEntry,
  pursesFor,
  waiveEntry,
  type PaymentDeps,
} from "../../src/foundry/payments.ts";
import {
  awaitsPayment,
  lockedOf,
  setLocked,
} from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup(
  status: "awaiting" | "locked" = "awaiting",
  gp = { hero: 0, purse: 0 },
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  await character.update({ "system.currency.gp": gp.hero });
  const bastion = await ensureStorage(world, character);
  await bastion.update({
    "system.currency": { pp: 0, gp: gp.purse, ep: 0, sp: 0, cp: 0 },
  });
  const entry: LedgerEntry = createEntry({
    id: "e1",
    facilityId: facility.id,
    source: "order",
    order: "craft",
    amountGp: 200,
    status,
    createdAt: 1,
  });
  await bastion.setFlag(M, "ledger.e1", entry);
  const card = {
    type: "bastionOrder",
    getFlag: (_s: string, k: string) => (k === "ledgerId" ? "e1" : undefined),
    update: vi.fn(() => Promise.resolve()),
  };
  const deps: PaymentDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [card as unknown as ChatMessageDocument],
    isGM: () => true,
    canManage: () => true,
    onError: vi.fn(),
  };
  return { world, character, facility, bastion, deps, card };
}

describe("applyPayment", () => {
  it("takes the owner's coins, then changes the purse and the rest in one update", async () => {
    // Arrange
    const { character, bastion } = await setup("awaiting", {
      hero: 300,
      purse: 100,
    });
    const plan = [
      { id: bastion.uuid, coins: EMPTY_COINS, paidCopper: 10_000 },
      {
        id: character.uuid,
        coins: { ...EMPTY_COINS, gp: 250 },
        paidCopper: 5000,
      },
    ];

    // Act
    await applyPayment(character, bastion, plan, { [`flags.${M}.note`]: 1 });

    // Assert
    expect(character.system.currency).toMatchObject({ gp: 250 });
    expect(bastion.updates.at(-1)).toEqual({
      "system.currency": EMPTY_COINS,
      [`flags.${M}.note`]: 1,
    });
  });

  it("changes only the rest when the plan takes nothing", async () => {
    const { character, bastion } = await setup("awaiting", {
      hero: 300,
      purse: 100,
    });
    const before = character.updates.length;

    await applyPayment(character, bastion, [], { [`flags.${M}.note`]: 2 });

    expect(character.updates).toHaveLength(before);
    expect(bastion.updates.at(-1)).toEqual({ [`flags.${M}.note`]: 2 });
    expect(bastion.system.currency).toMatchObject({ gp: 100 });
  });
});

describe("pursesFor", () => {
  it("lists the owner's coins before the bastion's purse", async () => {
    const { character, bastion } = await setup("awaiting", {
      hero: 3,
      purse: 7,
    });

    const purses = pursesFor(character, bastion, true);

    expect(purses.map((p) => p.id)).toEqual([character.uuid, bastion.uuid]);
    expect(availableCopper(purses)).toBe(1000);
  });

  it("leaves the owner's coins out while they're away", async () => {
    const { character, bastion } = await setup("awaiting", {
      hero: 3,
      purse: 7,
    });
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });

    expect(pursesFor(character, bastion, true).map((p) => p.id)).toEqual([
      bastion.uuid,
    ]);
    expect(pursesFor(character, bastion, false).map((p) => p.id)).toEqual([
      character.uuid,
      bastion.uuid,
    ]);
  });
});

describe("paying while the owner is away", () => {
  it("pays from the purse only, leaving the owner's coins alone", async () => {
    // Arrange
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 500,
      purse: 300,
    });
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });

    // Act
    const outcome = await payEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("settled");
    expect(character.system.currency).toMatchObject({ gp: 500 });
    expect(bastion.system.currency).toMatchObject({ gp: 100 });
  });

  it("says the purse is short when only the purse may pay", async () => {
    // Arrange
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 500,
      purse: 100,
    });
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });

    // Act
    const outcome = await payEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("short-away");
    expect(character.system.currency).toMatchObject({ gp: 500 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "awaiting",
    });
  });
});

describe("payEntry", () => {
  it("pays from the owner first, then the purse, and marks the entry paid", async () => {
    // Arrange
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 50,
      purse: 500,
    });

    // Act
    const outcome = await payEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("settled");
    expect(character.system.currency).toMatchObject({ gp: 0 });
    expect(bastion.system.currency).toMatchObject({ gp: 350 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "paid",
      payerUuid: character.uuid,
    });
  });

  it("keeps where the coins came from, so a cancel can give them back", async () => {
    // Arrange: 50 gp of the owner's, 150 gp of the purse's
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 50,
      purse: 500,
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      paidFrom: { character: 5000, purse: 15_000 },
    });
  });

  it("doesn't mark a finished order paid, which would block reissuing it", async () => {
    // Arrange: the order already completed, so progress was reset
    const { character, facility, deps } = await setup("locked", {
      hero: 200,
      purse: 0,
    });
    await facility.update({
      "system.progress": { value: 0, max: null, order: "", paid: false },
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(facility.system.progress).toMatchObject({ paid: false });
  });

  it("releases a frozen order and mirrors dnd5e's paid flags", async () => {
    // Arrange
    const { character, facility, bastion, deps, card } = await setup(
      "awaiting",
      { hero: 200, purse: 0 },
    );
    await facility.update({
      "system.progress": { value: 0, max: 7, order: "craft", paid: false },
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(awaitsPayment(bastion, facility.id)).toBe(false);
    expect(facility.system.progress).toMatchObject({ paid: true });
    expect(card.update).toHaveBeenCalledWith({ "system.costs.paid": true });
  });

  it("delivers locked results once they're paid", async () => {
    // Arrange
    const { world, character, facility, bastion, deps } = await setup(
      "locked",
      { hero: 200, purse: 0 },
    );
    world.documents.set(
      "Item.sword",
      new FakeItem({ name: "Longsword", type: "weapon" }),
    );
    await setLocked(bastion, facility.id, {
      items: [{ uuid: "Item.sword", quantity: 2 }],
      ledgerId: "e1",
      completedAt: 5,
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(lockedOf(bastion, facility.id)).toBeUndefined();
    expect(
      bastion.items.find((i) => i.name === "Longsword")?.system,
    ).toMatchObject({ quantity: 2 });
  });

  it("refuses when the owner and the purse fall short together", async () => {
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 100,
      purse: 99,
    });

    expect(await payEntry(character, "e1", deps)).toBe("short");
    expect(character.system.currency).toMatchObject({ gp: 100 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "awaiting",
    });
  });

  it("reports an entry that is gone or already settled", async () => {
    const { character, deps } = await setup("awaiting", {
      hero: 500,
      purse: 0,
    });
    await payEntry(character, "e1", deps);

    expect(await payEntry(character, "e1", deps)).toBe("missing");
    expect(await payEntry(character, "nope", deps)).toBe("missing");
  });
});

describe("waiveEntry", () => {
  it("settles without taking money", async () => {
    const { character, facility, bastion, deps } = await setup("awaiting", {
      hero: 500,
      purse: 0,
    });
    expect(awaitsPayment(bastion, facility.id)).toBe(true);

    expect(await waiveEntry(character, "e1", deps)).toBe("settled");
    expect(character.system.currency).toMatchObject({ gp: 500 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({ status: "waived" });
    expect(awaitsPayment(bastion, facility.id)).toBe(false);
  });
});

describe("forfeitEntry", () => {
  it("drops locked results without delivering them", async () => {
    // Arrange
    const { world, character, facility, bastion, deps } = await setup("locked");
    world.documents.set(
      "Item.sword",
      new FakeItem({ name: "Longsword", type: "weapon" }),
    );
    await setLocked(bastion, facility.id, {
      items: [{ uuid: "Item.sword", quantity: 2 }],
      ledgerId: "e1",
      completedAt: 5,
    });

    // Act
    const outcome = await forfeitEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("settled");
    expect(lockedOf(bastion, facility.id)).toBeUndefined();
    expect(bastion.items.find((i) => i.name === "Longsword")).toBeUndefined();
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "forfeited",
    });
  });

  it("can't forfeit an entry that is only awaiting", async () => {
    const { character, deps } = await setup("awaiting");

    expect(await forfeitEntry(character, "e1", deps)).toBe("missing");
  });

  it("can't forfeit a cost due on completion before anything was made", async () => {
    // Arrange: locked entry, but no locked batch yet (the order still runs)
    const { character, bastion, deps } = await setup("locked");

    // Act
    const outcome = await forfeitEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("missing");
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({ status: "locked" });
  });
});

describe("who may settle", () => {
  it("lets only a GM waive", async () => {
    const { character, bastion, deps } = await setup("awaiting");

    const outcome = await waiveEntry(character, "e1", {
      ...deps,
      isGM: () => false,
    });

    expect(outcome).toBe("forbidden");
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "awaiting",
    });
  });

  it("lets only the owner or a GM pay or forfeit", async () => {
    const { character, deps } = await setup("awaiting", {
      hero: 500,
      purse: 0,
    });
    const stranger = { ...deps, canManage: () => false };

    expect(await payEntry(character, "e1", stranger)).toBe("forbidden");
    expect(await forfeitEntry(character, "e1", stranger)).toBe("forbidden");
    expect(character.system.currency).toMatchObject({ gp: 500 });
  });
});

describe("paying safely", () => {
  it("takes the money once when Pay is clicked twice", async () => {
    // Arrange
    const { character, deps } = await setup("awaiting", {
      hero: 1000,
      purse: 0,
    });

    // Act
    const outcomes = await Promise.all([
      payEntry(character, "e1", deps),
      payEntry(character, "e1", deps),
    ]);

    // Assert
    expect(outcomes.sort()).toEqual(["busy", "settled"]);
    expect(character.system.currency).toMatchObject({ gp: 800 });
  });

  it("gives the character's coins back when recording the payment fails", async () => {
    // Arrange: the bastion actor refuses the update
    const { character, bastion, deps } = await setup("awaiting", {
      hero: 300,
      purse: 0,
    });
    vi.spyOn(bastion, "update").mockRejectedValueOnce(
      new Error("disconnected"),
    );

    // Act
    const paying = payEntry(character, "e1", deps);

    // Assert
    await expect(paying).rejects.toThrow("disconnected");
    expect(character.system.currency).toMatchObject({ gp: 300 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "awaiting",
    });
  });

  it("keeps locked results to retry when their delivery fails", async () => {
    // Arrange: the item can't be found, and creating fails
    const { world, character, facility, bastion, deps } = await setup(
      "locked",
      { hero: 200, purse: 0 },
    );
    world.documents.set(
      "Item.sword",
      new FakeItem({ name: "Longsword", type: "weapon" }),
    );
    await setLocked(bastion, facility.id, {
      items: [{ uuid: "Item.sword", quantity: 1 }],
      ledgerId: "e1",
      completedAt: 5,
    });
    vi.spyOn(bastion, "createEmbeddedDocuments").mockRejectedValueOnce(
      new Error("refused"),
    );

    // Act
    await expect(payEntry(character, "e1", deps)).rejects.toThrow("refused");

    // Assert: paid, and the batch is still there for the GM's repair
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({ status: "paid" });
    expect(lockedOf(bastion, facility.id)).toMatchObject({
      ledgerId: "e1",
    });
  });
});

describe("a bribe", () => {
  it("doesn't unfreeze a room waiting for its own order's payment", async () => {
    // Arrange: the room waits for e1 (its order); a bribe entry on the same room
    const { character, facility, bastion, deps } = await setup("awaiting", {
      hero: 1000,
      purse: 0,
    });
    await bastion.setFlag(
      M,
      "ledger.b1",
      createEntry({
        id: "b1",
        facilityId: facility.id,
        source: "bribe",
        amountGp: 100,
        status: "awaiting",
        createdAt: 2,
      }),
    );

    // Act
    await payEntry(character, "b1", deps);

    // Assert
    expect(awaitsPayment(bastion, facility.id)).toBe(true);
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "awaiting",
    });
  });
});
