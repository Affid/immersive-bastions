import { describe, expect, it, vi } from "vitest";
import { findBastionActor } from "../../src/foundry/bastion-actor.ts";
import {
  installCompletions,
  type AdvanceOptions,
  type TurnResult,
} from "../../src/foundry/completions.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  characterWithFacility,
  ensureStorage,
  storageOf,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";
import type { FakeActor } from "../fakes.ts";

type Listener = (...args: never[]) => unknown;

function hookBus() {
  const listeners = new Map<string, Listener[]>();
  return {
    on(hook: string, fn: Listener): number {
      listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
      return 1;
    },
    call(hook: string, ...args: unknown[]): void {
      for (const fn of listeners.get(hook) ?? [])
        (fn as (...a: unknown[]) => unknown)(...args);
    },
  };
}

/** A stand-in for dnd5e.bastion whose advanceTurn finishes a craft order. */
function fakeBastion(result: TurnResult) {
  const api = {
    advanceTurn: vi.fn(
      async (
        facility: FacilityItem,
        options?: AdvanceOptions,
      ): Promise<TurnResult> => {
        if (options?.performUpdates !== false)
          await facility.update({ "system.progress": { value: 0, max: null } });
        return result;
      },
    ),
    advanceAllFacilities: vi.fn((_actor: unknown, _options?: AdvanceOptions) =>
      Promise.resolve({}),
    ),
  };
  return api;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(result: TurnResult, settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const sword = new FakeItem({
    name: "Longsword",
    type: "weapon",
    system: { quantity: 1 },
  });
  world.documents.set("Compendium.x.Item.sword", sword);
  const bastion = fakeBastion(result);
  const hooks = hookBus();
  const onLocked = vi.fn(() => Promise.resolve());
  const onError = vi.fn();
  installCompletions(bastion, hooks, {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    onError,
    onLocked,
  });
  return {
    world,
    character,
    facility: facility as unknown as FacilityItem,
    bastion,
    hooks,
    onLocked,
    onError,
  };
}

const CRAFTED: TurnResult = {
  order: "craft",
  items: [{ uuid: "Compendium.x.Item.sword", quantity: 2 }],
  gold: 0,
  updates: {},
};

const swordsIn = (actor: FakeActor | undefined) =>
  actor?.items.filter((i) => i.name === "Longsword") ?? [];

describe("a finished order", () => {
  it("is delivered at once when advanceTurn saved its own update", async () => {
    // Arrange
    const { world, character, facility, bastion } = setup(CRAFTED);

    // Act
    await bastion.advanceTurn(facility);
    await flush();

    // Assert
    const storage = storageOf(world, character);
    expect(swordsIn(storage)[0]?.system.quantity).toBe(2);
  });

  it("waits for the saved update when advanceTurn didn't save it", async () => {
    // Arrange
    const { world, character, facility, bastion, hooks } = setup(CRAFTED);

    // Act: the calendar path advances without saving...
    await bastion.advanceTurn(facility, { performUpdates: false });
    await flush();
    const before = findBastionActor(character, world.port);
    // ...and saves the progress reset later
    hooks.call("updateItem", facility, { system: { progress: { value: 0 } } });
    await flush();

    // Assert
    expect(before).toBeUndefined();
    const storage = storageOf(world, character);
    expect(swordsIn(storage)).toHaveLength(1);
  });

  it("ignores unrelated updates of the facility", async () => {
    const { world, character, facility, bastion, hooks } = setup(CRAFTED);

    await bastion.advanceTurn(facility, { performUpdates: false });
    hooks.call("updateItem", facility, { name: "Renamed" });
    await flush();

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });

  it("is left in chat when that's the setting", async () => {
    const { world, character, facility, bastion } = setup(CRAFTED, {
      deliveryTarget: "chat",
    });

    await bastion.advanceTurn(facility);
    await flush();

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });

  it("is locked while its cost waits for completion", async () => {
    // Arrange
    const { world, character, facility, bastion, onLocked } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);
    const entry = createEntry({
      id: "e1",
      facilityId: facility.id,
      source: "order",
      order: "craft",
      amountGp: 200,
      status: "locked",
      createdAt: 1,
    });
    await storage.setFlag("immersive-bastions", "ledger", { e1: entry });

    // Act
    await bastion.advanceTurn(facility);
    await flush();

    // Assert
    expect(swordsIn(storage)).toHaveLength(0);
    expect(facility.getFlag("immersive-bastions", "lockedBatch")).toMatchObject(
      {
        ledgerId: "e1",
        items: CRAFTED.items,
      },
    );
    expect(onLocked).toHaveBeenCalledOnce();
  });

  it("does nothing for a facility's turn without an order", async () => {
    const { world, character, facility, bastion } = setup({
      order: "maintain",
      updates: {},
    });

    await bastion.advanceTurn(facility);
    await flush();

    expect(findBastionActor(character, world.port)).toBeUndefined();
  });
});

describe("a room awaiting payment", () => {
  it("makes no progress", async () => {
    // Arrange
    const { facility, bastion } = setup(CRAFTED);
    await facility.setFlag("immersive-bastions", "awaitingPayment", true);

    // Act
    const result = await bastion.advanceTurn(facility);

    // Assert: dnd5e's advanceTurn never ran, so nothing was saved
    expect(result).toEqual({ updates: {} });
    expect((facility as unknown as FakeItem).updates).toEqual([]);
  });
});

describe("a bastion turn", () => {
  it("is counted once per world time on the bastion actor", async () => {
    // Arrange
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    // Act
    await bastion.advanceAllFacilities(character);
    await bastion.advanceAllFacilities(character);
    world.time += 604800;
    await bastion.advanceAllFacilities(character, { turn: true });
    await bastion.advanceAllFacilities(character, { turn: false });

    // Assert
    expect(storage.getFlag("immersive-bastions", "turn")).toEqual({
      index: 2,
      lastTurnAt: 1000 + 604800,
    });
  });

  it("is counted only by the active GM", async () => {
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);
    world.gm = false;

    await bastion.advanceAllFacilities(character);

    expect(storage.getFlag("immersive-bastions", "turn")).toBeUndefined();
  });
});

describe("the turn's chat card", () => {
  const card = () => ({
    type: "bastionTurn",
    system: {
      items: [{ uuid: "x", quantity: 1, claimed: false }],
      gold: { value: 5 },
    },
    updateSource: vi.fn(),
  });

  it("marks results claimed when the module delivers them", () => {
    const { hooks } = setup(CRAFTED);
    const message = card();

    hooks.call("preCreateChatMessage", message);

    expect(message.updateSource).toHaveBeenCalledWith({
      "system.items": [{ uuid: "x", quantity: 1, claimed: true }],
      "system.gold.claimed": true,
    });
  });

  it("is left alone when results stay in chat or for other messages", () => {
    const { hooks } = setup(CRAFTED, { deliveryTarget: "chat" });
    const message = card();
    const other = { ...card(), type: "base" };

    hooks.call("preCreateChatMessage", message);
    hooks.call("preCreateChatMessage", other);

    expect(message.updateSource).not.toHaveBeenCalled();
    expect(other.updateSource).not.toHaveBeenCalled();
  });
});
