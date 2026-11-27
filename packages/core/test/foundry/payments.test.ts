import { describe, expect, it, vi } from "vitest";
import { createEntry, type LedgerEntry } from "../../src/domain/ledger.ts";
import {
  availableCopper,
  forfeitEntry,
  payEntry,
  pursesFor,
  waiveEntry,
  type PaymentDeps,
} from "../../src/foundry/payments.ts";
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
  };
  return { world, character, facility, bastion, deps, card };
}

describe("pursesFor", () => {
  it("lists the owner's coins before the bastion's purse", async () => {
    const { character, bastion } = await setup("awaiting", {
      hero: 3,
      purse: 7,
    });

    const purses = pursesFor(character, bastion);

    expect(purses.map((p) => p.id)).toEqual([character.uuid, bastion.uuid]);
    expect(availableCopper(purses)).toBe(1000);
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

  it("doesn't mark a finished order paid, which would block reissuing it", async () => {
    // Arrange: the order already completed, so progress was reset
    const { character, facility, deps } = await setup("locked", {
      hero: 200,
      purse: 0,
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(facility.system.progress).toMatchObject({ paid: false });
  });

  it("releases a frozen order and mirrors dnd5e's paid flags", async () => {
    // Arrange
    const { character, facility, deps, card } = await setup("awaiting", {
      hero: 200,
      purse: 0,
    });
    await facility.setFlag(M, "awaitingPayment", true);
    await facility.update({
      "system.progress": { value: 0, max: 7, order: "craft", paid: false },
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(facility.getFlag(M, "awaitingPayment")).toBeUndefined();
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
    await facility.setFlag(M, "lockedBatch", {
      items: [{ uuid: "Item.sword", quantity: 2 }],
      ledgerId: "e1",
      completedAt: 5,
    });

    // Act
    await payEntry(character, "e1", deps);

    // Assert
    expect(facility.getFlag(M, "lockedBatch")).toBeUndefined();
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
    await facility.setFlag(M, "awaitingPayment", true);

    expect(await waiveEntry(character, "e1", deps)).toBe("settled");
    expect(character.system.currency).toMatchObject({ gp: 500 });
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({ status: "waived" });
    expect(facility.getFlag(M, "awaitingPayment")).toBeUndefined();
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
    await facility.setFlag(M, "lockedBatch", {
      items: [{ uuid: "Item.sword", quantity: 2 }],
      ledgerId: "e1",
      completedAt: 5,
    });

    // Act
    const outcome = await forfeitEntry(character, "e1", deps);

    // Assert
    expect(outcome).toBe("settled");
    expect(facility.getFlag(M, "lockedBatch")).toBeUndefined();
    expect(bastion.items.find((i) => i.name === "Longsword")).toBeUndefined();
    expect(bastion.getFlag(M, "ledger.e1")).toMatchObject({
      status: "forfeited",
    });
  });

  it("can't forfeit an entry that is only awaiting", async () => {
    const { character, deps } = await setup("awaiting");

    await expect(forfeitEntry(character, "e1", deps)).rejects.toThrow(
      'can\'t go from "awaiting" to "forfeited"',
    );
  });
});
