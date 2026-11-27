import { describe, expect, it, vi } from "vitest";
import {
  createEntry,
  transition,
  type LedgerStatus,
} from "../../src/domain/ledger.ts";
import type { PaymentDeps } from "../../src/foundry/payments.ts";
import { repairRooms } from "../../src/foundry/repair.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup(messages: ChatMessageDocument[] = []) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  world.documents.set(
    "Item.sword",
    new FakeItem({ name: "Longsword", type: "weapon" }),
  );
  const deps: PaymentDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => messages,
    isGM: () => true,
    canManage: () => true,
    onError: vi.fn(),
  };
  const entry = (status: "awaiting" | "locked", settledAs?: LedgerStatus) => {
    const made = createEntry({
      id: "e1",
      facilityId: facility.id,
      source: "order",
      order: "craft",
      amountGp: 50,
      status,
      createdAt: 1,
    });
    return settledAs ? transition(made, settledAs, 2) : made;
  };
  return { world, character, facility, bastion, deps, entry };
}

const BATCH = {
  items: [{ uuid: "Item.sword", quantity: 1 }],
  ledgerId: "e1",
  completedAt: 5,
};

describe("repairRooms", () => {
  it("posts a new card for a room waiting for payment whose card is gone", async () => {
    // Arrange
    const { world, character, facility, bastion, deps, entry } = await setup();
    await bastion.setFlag(M, "ledger.e1", entry("awaiting"));
    await facility.setFlag(M, "awaitingPayment", true);

    // Act
    await repairRooms([character], deps);

    // Assert
    expect(world.messages).toHaveLength(1);
    expect(world.messages[0]).toMatchObject({
      flags: { [M]: { card: "awaiting", ledgerId: "e1" } },
    });
    expect(facility.getFlag(M, "awaitingPayment")).toBe(true);
  });

  it("leaves a room alone whose card still exists", async () => {
    const card = {
      getFlag: (_s: string, k: string) => (k === "ledgerId" ? "e1" : undefined),
    } as unknown as ChatMessageDocument;
    const { world, character, facility, bastion, deps, entry } = await setup([
      card,
    ]);
    await bastion.setFlag(M, "ledger.e1", entry("awaiting"));
    await facility.setFlag(M, "awaitingPayment", true);

    await repairRooms([character], deps);

    expect(world.messages).toHaveLength(0);
  });

  it("releases a frozen room whose ledger entry is gone, with a warning", async () => {
    const { world, character, facility, deps } = await setup();
    await facility.setFlag(M, "awaitingPayment", true);

    await repairRooms([character], deps);

    expect(facility.getFlag(M, "awaitingPayment")).toBeUndefined();
    expect(world.notices[0]?.level).toBe("warn");
  });

  it("delivers locked results that were paid before an interruption", async () => {
    // Arrange
    const { character, facility, bastion, deps, entry } = await setup();
    await bastion.setFlag(M, "ledger.e1", entry("locked", "paid"));
    await facility.setFlag(M, "lockedBatch", BATCH);

    // Act
    await repairRooms([character], deps);

    // Assert
    expect(bastion.items.find((i) => i.name === "Longsword")).toBeDefined();
    expect(facility.getFlag(M, "lockedBatch")).toBeUndefined();
  });

  it("posts a new card for locked results whose card is gone", async () => {
    const { world, character, facility, bastion, deps, entry } = await setup();
    await bastion.setFlag(M, "ledger.e1", entry("locked"));
    await facility.setFlag(M, "lockedBatch", BATCH);

    await repairRooms([character], deps);

    expect(world.messages[0]).toMatchObject({
      flags: { [M]: { card: "locked" } },
    });
  });
});
