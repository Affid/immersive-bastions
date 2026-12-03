import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  forgetAdvance,
  installCompletions,
  resumeDeliveries,
  type AdvanceOptions,
  type CompletionDeps,
  type TurnResult,
} from "../../src/foundry/completions.ts";
import { readyForRecruit } from "../../src/foundry/recruits.ts";
import { lockedOf, pendingOf } from "../../src/foundry/room-store.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
  storageOf,
} from "../fakes.ts";
import type { FakeActor, FakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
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

const RESET = { "system.progress": { value: 0, max: null, order: "" } };

/** A stand-in for dnd5e.bastion whose advanceTurn finishes an order. */
function fakeBastion(result: TurnResult) {
  return {
    advanceTurn: vi.fn(
      async (
        facility: FacilityItem,
        options?: AdvanceOptions,
      ): Promise<TurnResult> => {
        if (options?.performUpdates !== false) await facility.update(RESET);
        return result;
      },
    ),
    advanceAllFacilities: vi.fn((_actor: unknown, _options?: AdvanceOptions) =>
      Promise.resolve({}),
    ),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

function setup(result: TurnResult, settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: 7, order: "craft", paid: false },
  });
  world.documents.set(
    "Compendium.x.Item.sword",
    new FakeItem({ name: "Longsword", type: "weapon" }),
  );
  const bastion = fakeBastion(result);
  const hooks = hookBus();
  const deps: CompletionDeps = {
    port: world.port,
    isGM: () => world.gm,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    onError: vi.fn(),
    serial: createSerializer(),
    onLocked: vi.fn(() => Promise.resolve()),
  };
  installCompletions(bastion, hooks, deps);
  return {
    world,
    character,
    facility: facility as unknown as FacilityItem,
    fake: facility,
    bastion,
    hooks,
    deps,
  };
}

/** dnd5e's bastion wrapped again, with other deps, in the same world. */
function setupWith(deps: CompletionDeps, world: ReturnType<typeof fakeWorld>) {
  const bastion = fakeBastion(CRAFTED);
  installCompletions(bastion, hookBus(), { ...deps, port: world.port });
  return bastion;
}

const CRAFTED: TurnResult = {
  order: "craft",
  items: [{ uuid: "Compendium.x.Item.sword", quantity: 2 }],
  gold: 0,
  updates: {},
};

const swordsIn = (actor: FakeActor | undefined) =>
  actor?.items.filter((i) => i.name === "Longsword") ?? [];
/** The room's deliveries in progress, kept on its bastion actor. */
function pendingIn(world: FakeWorld, facility: FakeItem): readonly unknown[] {
  const character = facility.parent;
  return character ? pendingOf(storageOf(world, character), facility.id) : [];
}

describe("a finished order", () => {
  it("is delivered at once when advanceTurn saved its own update", async () => {
    const { world, character, facility, bastion, fake } = setup(CRAFTED);

    await bastion.advanceTurn(facility);
    await flush();

    expect(swordsIn(storageOf(world, character))[0]?.system.quantity).toBe(2);
    expect(pendingIn(world, fake)).toEqual([]);
  });

  it("is kept until the progress reset is saved", async () => {
    // Arrange
    const { world, character, facility, bastion, hooks, fake } = setup(CRAFTED);

    // Act: the calendar path advances without saving...
    await bastion.advanceTurn(facility, { performUpdates: false });
    await flush();
    const kept = pendingIn(world, fake);
    const before = swordsIn(storageOf(world, character));
    // ...and saves the progress reset later
    await fake.update(RESET);
    hooks.call("updateItem", facility, { system: { progress: { value: 0 } } });
    await flush();

    // Assert
    expect(kept).toHaveLength(1);
    expect(before).toHaveLength(0);
    expect(swordsIn(storageOf(world, character))).toHaveLength(1);
    expect(pendingIn(world, fake)).toEqual([]);
  });

  it("isn't delivered when the progress update didn't reset the order", async () => {
    // Arrange: the turn's batch was never saved; a later write changes progress
    const { world, character, facility, bastion, hooks, fake } = setup(CRAFTED);
    await bastion.advanceTurn(facility, { performUpdates: false });

    // Act
    hooks.call("updateItem", facility, {
      system: { progress: { paid: true } },
    });
    await flush();

    // Assert: dropped, since the order will finish again later
    expect(swordsIn(storageOf(world, character))).toHaveLength(0);
    expect(pendingIn(world, fake)).toEqual([]);
  });

  it("ignores updates of the facility that don't touch progress", async () => {
    const { world, character, facility, bastion, hooks, fake } = setup(CRAFTED);

    await bastion.advanceTurn(facility, { performUpdates: false });
    hooks.call("updateItem", facility, { name: "Renamed" });
    await flush();

    expect(swordsIn(storageOf(world, character))).toHaveLength(0);
    expect(pendingIn(world, fake)).toHaveLength(1);
  });

  it("is left in chat when that's the setting", async () => {
    const { world, character, facility, bastion } = setup(CRAFTED, {
      deliveryTarget: "chat",
    });

    await bastion.advanceTurn(facility);
    await flush();

    expect(swordsIn(storageOf(world, character))).toHaveLength(0);
  });

  it("is locked while its cost waits for completion", async () => {
    // Arrange
    const { world, character, facility, bastion, deps } = setup(CRAFTED);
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
    await storage.setFlag(M, "ledger", { e1: entry });

    // Act
    await bastion.advanceTurn(facility);
    await flush();

    // Assert
    expect(swordsIn(storage)).toHaveLength(0);
    expect(lockedOf(storage, facility.id)).toMatchObject({
      ledgerId: "e1",
      items: CRAFTED.items,
    });
    expect(deps.onLocked).toHaveBeenCalledOnce();
  });

  it("waives a cost due on completion when nothing was made", async () => {
    // Arrange: the crafted item was gone, so dnd5e reported none
    const { world, character, facility, bastion } = setup({
      ...CRAFTED,
      items: [{ uuid: null, quantity: 1 }],
    });
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, "ledger", {
      e1: createEntry({
        id: "e1",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 200,
        status: "locked",
        createdAt: 1,
      }),
    });

    // Act
    await bastion.advanceTurn(facility);
    await flush();

    // Assert
    expect(storage.getFlag(M, "ledger.e1")).toMatchObject({ status: "waived" });
  });

  it("does nothing for a facility's turn without an order", async () => {
    const { world, character, facility, bastion, fake } = setup({
      order: "maintain",
      updates: {},
    });

    await bastion.advanceTurn(facility);
    await flush();

    expect(storageOf(world, character)?.items.all ?? []).toEqual([]);
    expect(pendingIn(world, fake)).toEqual([]);
  });

  it("credits both rooms when two finish gold orders in the same turn", async () => {
    // Arrange
    const { world, character, facility, bastion } = setup({
      order: "trade",
      items: [],
      gold: 100,
      updates: {},
    });
    const second = character.addItem({
      name: "Storehouse",
      type: "facility",
      system: {
        type: { value: "special", subtype: "storehouse" },
        progress: { value: 0, max: 7, order: "trade" },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    }) as unknown as FacilityItem;
    await ensureStorage(world, character);

    // Act
    await Promise.all([
      bastion.advanceTurn(facility),
      bastion.advanceTurn(second),
    ]);
    await flush();

    // Assert
    expect(storageOf(world, character)?.system.currency).toMatchObject({
      gp: 200,
    });
  });
});

describe("resumeDeliveries", () => {
  it("delivers confirmed records and drops turns that were never saved", async () => {
    // Arrange: two records left by an interrupted session
    const { world, character, fake, deps } = setup(CRAFTED);
    const record = (confirmed: boolean, before: object) => ({
      order: "craft",
      items: [{ uuid: "Compendium.x.Item.sword", quantity: 1 }],
      gold: 0,
      completedAt: 5,
      before,
      confirmed,
      delivered: 0,
    });
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, "deliveries", {
      [fake.id]: {
        done: record(true, { value: 0, max: 7, order: "craft" }),
        unsaved: record(false, { value: 0, max: 7, order: "craft" }),
      },
    });

    // Act
    await resumeDeliveries([character], deps);

    // Assert
    expect(swordsIn(storage)[0]?.system.quantity).toBe(1);
    expect(pendingIn(world, fake)).toEqual([]);
  });
});

describe("a finished recruit that needs the GM's chunk", () => {
  /** A Teleportation Circle's recruit, finished and saved before a restart. */
  async function recruited(services: () => Promise<unknown>) {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(
      world,
      "teleportationCircle",
    );
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, "deliveries", {
      [facility.id]: {
        done: {
          order: "recruit",
          items: [],
          gold: 0,
          completedAt: 5,
          before: { value: 0, max: null, order: "" },
          confirmed: true,
          delivered: 0,
        },
      },
    });
    const onRecruit = vi.fn(() => Promise.resolve());
    const deps: CompletionDeps = {
      port: world.port,
      isGM: () => true,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
      readyForRecruit: (f) => readyForRecruit(f, services),
      onRecruit,
    };
    return { world, character, facility, storage, deps, onRecruit };
  }

  it("stays pending and unmarked when the chunk fails to load", async () => {
    // Arrange
    const failure = new Error("chunk failed");
    const ctx = await recruited(() => Promise.reject(failure));

    // Act
    await resumeDeliveries([ctx.character], ctx.deps);

    // Assert
    expect(ctx.onRecruit).not.toHaveBeenCalled();
    expect(ctx.deps.onError).toHaveBeenCalledWith(failure);
    expect(pendingIn(ctx.world, ctx.facility)).toEqual([
      expect.objectContaining({ key: "done", delivered: 0 }),
    ]);
  });

  it("completes once when a later load succeeds", async () => {
    // Arrange
    const services = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockResolvedValue({});
    const ctx = await recruited(services);
    await resumeDeliveries([ctx.character], ctx.deps);

    // Act
    await resumeDeliveries([ctx.character], ctx.deps);
    await resumeDeliveries([ctx.character], ctx.deps);

    // Assert
    expect(ctx.onRecruit).toHaveBeenCalledTimes(1);
    expect(pendingIn(ctx.world, ctx.facility)).toEqual([]);
  });
});

describe("a room awaiting payment", () => {
  it("makes no progress", async () => {
    const { world, character, facility, bastion, fake } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, "ledger", {
      e1: createEntry({
        id: "e1",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 200,
        status: "awaiting",
        createdAt: 1,
      }),
    });
    const updates = fake.updates.length;

    const result = await bastion.advanceTurn(facility);

    expect(result).toEqual({ updates: {} });
    expect(fake.updates).toHaveLength(updates);
  });
});

describe("a room the check before an advance holds", () => {
  it("makes no progress", async () => {
    const { world, character, facility, bastion, fake } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, `orderHolds.${facility.id}`, {
      reason: "changed",
      costGp: 50,
      at: 1,
    });
    const updates = fake.updates.length;

    const result = await bastion.advanceTurn(facility);

    expect(result).toEqual({ updates: {} });
    expect(fake.updates).toHaveLength(updates);
  });
});

describe("completing orders on a player's client", () => {
  it("is refused, with a notice", async () => {
    const { world, facility, bastion, fake } = setup(CRAFTED);
    world.gm = false;
    const updates = fake.updates.length;

    const result = await bastion.advanceTurn(facility);

    expect(result).toEqual({ updates: {} });
    expect(fake.updates).toHaveLength(updates);
    expect(world.notices[0]?.message).toBe("immersive-bastions.holds.gmOnly");
  });
});

describe("the check before an advance", () => {
  it("runs on any GM's client before any room moves", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const calls: string[] = [];
    let gm = true;
    const bastion = {
      advanceTurn: vi.fn((_f: FacilityItem, _o?: AdvanceOptions) =>
        Promise.resolve({}),
      ),
      advanceAllFacilities: vi.fn((_a: unknown, _o?: AdvanceOptions) => {
        calls.push("advance");
        return Promise.resolve({});
      }),
    };
    installCompletions(bastion, hookBus(), {
      port: world.port,
      isGM: () => gm,
      audit: () => {
        calls.push("audit");
        return Promise.resolve();
      },
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
    });

    await bastion.advanceAllFacilities(character, { duration: 7 });
    // A second GM, who isn't the active one, advances too.
    world.gm = false;
    await bastion.advanceAllFacilities(character, { duration: 7 });
    gm = false;
    await bastion.advanceAllFacilities(character, { duration: 7 });

    expect(calls).toEqual(["audit", "advance", "audit", "advance", "advance"]);
  });
});

describe("a bastion turn", () => {
  it("is counted for each real advance, even at the same world time", async () => {
    // Arrange: manual mode, where dnd5e's Advance doesn't move world time
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    // Act: two GM advances a minute apart, a repeat from another module
    await bastion.advanceAllFacilities(character);
    world.clock += 500;
    await bastion.advanceAllFacilities(character);
    world.clock += 60_000;
    await bastion.advanceAllFacilities(character);

    // Assert
    expect(storage.getFlag(M, "turn")).toMatchObject({ index: 2 });
  });

  it("is counted again at once after an undo forgets the last one", async () => {
    // Arrange
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    // Act: an advance, an undo, then the turn played again within moments
    await bastion.advanceAllFacilities(character);
    forgetAdvance(character.uuid);
    world.clock += 500;
    await bastion.advanceAllFacilities(character);

    // Assert
    expect(storage.getFlag(M, "turn")).toMatchObject({ index: 2 });
  });

  it("is counted for each week of a run, back to back at the same time", async () => {
    // Arrange
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    // Act: two run weeks within moments, in manual mode
    await bastion.advanceAllFacilities(character, {
      duration: 7,
      runWeek: true,
    });
    world.clock += 10;
    await bastion.advanceAllFacilities(character, {
      duration: 7,
      runWeek: true,
    });

    // Assert
    expect(storage.getFlag(M, "turn")).toMatchObject({ index: 2 });
  });

  it("isn't counted for daily progress or a single calendar day", async () => {
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    await bastion.advanceAllFacilities(character, { turn: false });
    await bastion.advanceAllFacilities(character, { duration: 1 });

    expect(storage.getFlag(M, "turn")).toBeUndefined();
  });

  it("is counted for the calendar's turn button, which passes no days", async () => {
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);

    await bastion.advanceAllFacilities(character, { duration: 0 });

    expect(storage.getFlag(M, "turn")).toMatchObject({ index: 1 });
  });

  it("is counted only by the active GM", async () => {
    const { world, character, bastion } = setup(CRAFTED);
    const storage = await ensureStorage(world, character);
    world.gm = false;

    await bastion.advanceAllFacilities(character);

    expect(storage.getFlag(M, "turn")).toBeUndefined();
  });
});

describe("an advance's days", () => {
  it("are handed on for each advance on the active GM's client", async () => {
    // Arrange
    const { world, character, bastion, deps } = setup(CRAFTED);
    const onAdvance = vi.fn(() => Promise.resolve());
    const advanced = setupWith({ ...deps, onAdvance }, world);

    // Act: a manual turn, a calendar day, and a turn's end with no days
    await advanced.advanceAllFacilities(character);
    world.time += 86_400;
    await advanced.advanceAllFacilities(character, {
      duration: 1,
      turn: false,
    });
    world.time += 1;
    await advanced.advanceAllFacilities(character, { duration: 0 });

    // Assert
    expect(onAdvance.mock.calls).toEqual([
      [character, 7],
      [character, 1],
    ]);
    expect(bastion).toBeDefined();
  });

  it("are not handed on twice for one advance, nor on a player's client", async () => {
    // Arrange
    const { world, character, deps } = setup(CRAFTED);
    const onAdvance = vi.fn(() => Promise.resolve());
    const advanced = setupWith({ ...deps, onAdvance }, world);

    // Act: another module repeats the advance at once; then a player's client
    await advanced.advanceAllFacilities(character, { duration: 7 });
    world.clock += 100;
    await advanced.advanceAllFacilities(character, { duration: 7 });
    world.gm = false;
    world.time += 100;
    await advanced.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("are counted from the calendar when the call doesn't say", async () => {
    const { world, character, deps } = setup(CRAFTED);
    const onAdvance = vi.fn(() => Promise.resolve());
    world.calendar = true;
    const advanced = setupWith({ ...deps, onAdvance }, world);

    await advanced.advanceAllFacilities(character);

    expect(onAdvance).not.toHaveBeenCalled();
  });
});

describe("the days before an advance", () => {
  /** dnd5e's bastion, wrapped, noting the order of the audit, the hand-off and the advance. */
  function ordered(world: FakeWorld, isGM = () => true) {
    const calls: string[] = [];
    const bastion = {
      advanceTurn: vi.fn((_f: FacilityItem, _o?: AdvanceOptions) =>
        Promise.resolve({}),
      ),
      advanceAllFacilities: vi.fn((_a: unknown, _o?: AdvanceOptions) => {
        calls.push("advance");
        return Promise.resolve({});
      }),
    };
    installCompletions(bastion, hookBus(), {
      port: world.port,
      isGM,
      audit: () => {
        calls.push("audit");
        return Promise.resolve();
      },
      beforeAdvance: (_actor, days) => {
        calls.push(`before ${String(days)}`);
        return Promise.resolve();
      },
      onAdvance: (_actor, days) => {
        calls.push(`after ${String(days)}`);
        return Promise.resolve();
      },
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
    });
    return { bastion, calls };
  }

  it("are handed on after the check and before any room moves", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = ordered(world);

    // Act
    await bastion.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(calls).toEqual(["audit", "before 7", "advance", "after 7"]);
  });

  it("are handed on once per advance; a repeat isn't, a run's week is", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = ordered(world);

    // Act: an advance, another module's repeat, two run weeks at once
    await bastion.advanceAllFacilities(character, { duration: 7 });
    world.clock += 100;
    await bastion.advanceAllFacilities(character, { duration: 7 });
    world.clock += 100;
    await bastion.advanceAllFacilities(character, {
      duration: 7,
      runWeek: true,
    });
    world.clock += 10;
    await bastion.advanceAllFacilities(character, {
      duration: 7,
      runWeek: true,
    });

    // Assert
    expect(calls.filter((c) => c.startsWith("before"))).toEqual([
      "before 7",
      "before 7",
      "before 7",
    ]);
  });

  it("are not handed on for no days, nor by a player or another GM", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    let gm = true;
    const { bastion, calls } = ordered(world, () => gm);

    // Act: no days; then a GM who isn't the active one; then a player
    await bastion.advanceAllFacilities(character, { duration: 0 });
    world.gm = false;
    world.time += 100;
    await bastion.advanceAllFacilities(character, { duration: 7 });
    gm = false;
    world.time += 100;
    await bastion.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(calls.filter((c) => c.startsWith("before"))).toEqual([]);
    expect(calls.filter((c) => c === "advance")).toHaveLength(3);
  });

  it("are handed on even when the check fails", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const beforeAdvance = vi.fn(() => Promise.resolve());
    const onError = vi.fn();
    const bastion = fakeBastion(CRAFTED);
    installCompletions(bastion, hookBus(), {
      port: world.port,
      isGM: () => true,
      audit: () => Promise.reject(new Error("check failed")),
      beforeAdvance,
      settings: () => DEFAULT_SETTINGS,
      onError,
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
    });

    // Act
    await bastion.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(beforeAdvance).toHaveBeenCalledWith(character, 7);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("let the advance go on when the hand-off fails", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const onError = vi.fn();
    const bastion = fakeBastion(CRAFTED);
    const original = bastion.advanceAllFacilities;
    installCompletions(bastion, hookBus(), {
      port: world.port,
      isGM: () => true,
      beforeAdvance: () => Promise.reject(new Error("no chunk")),
      settings: () => DEFAULT_SETTINGS,
      onError,
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
    });

    // Act
    await bastion.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(original).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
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

  it("marks them claimed in chat mode too when costs are due on completion", () => {
    const { hooks } = setup(CRAFTED, {
      deliveryTarget: "chat",
      paymentTiming: "completion",
    });
    const message = card();

    hooks.call("preCreateChatMessage", message);

    expect(message.updateSource).toHaveBeenCalledOnce();
  });

  it("is left alone when results stay in chat, and for other messages", () => {
    const { hooks } = setup(CRAFTED, { deliveryTarget: "chat" });
    const message = card();
    const other = { ...card(), type: "base" };

    hooks.call("preCreateChatMessage", message);
    hooks.call("preCreateChatMessage", other);

    expect(message.updateSource).not.toHaveBeenCalled();
    expect(other.updateSource).not.toHaveBeenCalled();
  });
});

describe("an order with an outcome of its own", () => {
  async function finished(
    subtype: string,
    order: string,
    ready: () => Promise<void> = () => Promise.resolve(),
  ) {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, subtype);
    const storage = await ensureStorage(world, character);
    await storage.setFlag(M, "deliveries", {
      [facility.id]: {
        done: {
          order,
          items: [],
          gold: 0,
          completedAt: 5,
          before: { value: 0, max: null, order: "" },
          confirmed: true,
          delivered: 0,
        },
      },
    });
    const seen: string[] = [];
    const onOutcome = vi.fn((_f: unknown, o: string) => {
      seen.push(o);
      return Promise.resolve();
    });
    const deps: CompletionDeps = {
      port: world.port,
      isGM: () => true,
      settings: () => DEFAULT_SETTINGS,
      onError: vi.fn(),
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
      readyForOutcome: ready,
      onOutcome,
    };
    return { world, character, facility, deps, onOutcome, seen };
  }

  it("runs a lore room's research outcome once, then forgets the record", async () => {
    // Arrange
    const ctx = await finished("library", "research");

    // Act
    await resumeDeliveries([ctx.character], ctx.deps);
    await resumeDeliveries([ctx.character], ctx.deps);

    // Assert
    expect(ctx.seen).toEqual(["research"]);
    expect(pendingIn(ctx.world, ctx.facility)).toEqual([]);
  });

  it("runs the Gaming Hall's winnings", async () => {
    const ctx = await finished("gamingHall", "trade");
    await resumeDeliveries([ctx.character], ctx.deps);
    expect(ctx.seen).toEqual(["trade"]);
  });

  it("runs nothing for an order without one", async () => {
    const ctx = await finished("smithy", "research");
    await resumeDeliveries([ctx.character], ctx.deps);
    expect(ctx.onOutcome).not.toHaveBeenCalled();
    expect(pendingIn(ctx.world, ctx.facility)).toEqual([]);
  });

  it("waits, unmarked, while the GM's chunk fails to load", async () => {
    // Arrange
    const failure = new Error("chunk failed");
    const ctx = await finished("library", "research", () =>
      Promise.reject(failure),
    );

    // Act
    await resumeDeliveries([ctx.character], ctx.deps);

    // Assert
    expect(ctx.onOutcome).not.toHaveBeenCalled();
    expect(ctx.deps.onError).toHaveBeenCalledWith(failure);
    expect(pendingIn(ctx.world, ctx.facility)).toEqual([
      expect.objectContaining({ key: "done", delivered: 0 }),
    ]);
  });

  it("is marked before it runs, so a failure never runs it twice", async () => {
    // Arrange
    const ctx = await finished("library", "research");
    ctx.onOutcome.mockRejectedValueOnce(new Error("journal failed"));

    // Act
    await resumeDeliveries([ctx.character], ctx.deps).catch(() => undefined);
    await resumeDeliveries([ctx.character], ctx.deps).catch(() => undefined);

    // Assert
    expect(ctx.onOutcome).toHaveBeenCalledTimes(1);
  });
});

describe("the turn log's calls", () => {
  function logged(world: FakeWorld, fail = false) {
    const calls: string[] = [];
    const bastion = {
      advanceTurn: vi.fn((_f: FacilityItem, _o?: AdvanceOptions) =>
        Promise.resolve({}),
      ),
      advanceAllFacilities: vi.fn((_a: unknown, _o?: AdvanceOptions) => {
        calls.push("advance");
        return fail ? Promise.reject(new Error("dnd5e")) : Promise.resolve({});
      }),
    };
    const onError = vi.fn();
    installCompletions(bastion, hookBus(), {
      port: world.port,
      isGM: () => world.gm,
      audit: () => {
        calls.push("audit");
        return Promise.resolve();
      },
      settings: () => DEFAULT_SETTINGS,
      onError,
      serial: createSerializer(),
      onLocked: vi.fn(() => Promise.resolve()),
      turnLog: {
        start: (_actor, days, day) => {
          const deferred = day?.deferred ? " deferred" : "";
          calls.push(`${day ? "day" : "start"} ${String(days)}${deferred}`);
          return Promise.resolve();
        },
        end: (_actor, day) => {
          calls.push(day ? "end day" : "end");
          return Promise.resolve();
        },
      },
    });
    return { bastion, calls, onError };
  }

  it("opens after the check and closes after a turn's end", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = logged(world);

    // Act
    await bastion.advanceAllFacilities(character);
    world.calendar = true;
    world.clock += 60_000;
    await bastion.advanceAllFacilities(character, { duration: 0 });

    // Assert
    expect(calls).toEqual([
      "audit",
      "start 7",
      "advance",
      "end",
      "audit",
      "start 0",
      "advance",
      "end",
    ]);
  });

  it("isn't called for a repeat or another GM", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = logged(world);

    // Act
    await bastion.advanceAllFacilities(character);
    world.clock += 500;
    await bastion.advanceAllFacilities(character);
    world.gm = false;
    world.clock += 60_000;
    await bastion.advanceAllFacilities(character);
    await bastion.advanceAllFacilities(character, { duration: 2, turn: false });

    // Assert
    expect(calls.filter((c) => /^(start|day)/.test(c))).toEqual(["start 7"]);
    expect(calls.filter((c) => c === "end")).toHaveLength(1);
  });

  it("opens a day's capture for an advance shorter than a turn", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = logged(world);
    world.calendar = true;

    // Act: dnd5e's midnights, a daily advance written at once, no days
    await bastion.advanceAllFacilities(character, {
      duration: 2,
      performUpdates: false,
      summary: "auto",
      turn: false,
    });
    await bastion.advanceAllFacilities(character, { duration: 1 });
    await bastion.advanceAllFacilities(character, {
      duration: 0,
      turn: false,
    });

    // Assert
    expect(calls).toEqual([
      "audit",
      "day 2 deferred",
      "advance",
      "end day",
      "audit",
      "day 1",
      "advance",
      "end day",
      "audit",
      "advance",
    ]);
  });

  it("closes even when dnd5e's advance fails", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const { bastion, calls } = logged(world, true);

    // Act
    const advance = bastion.advanceAllFacilities(character);

    // Assert
    await expect(advance).rejects.toThrow("dnd5e");
    expect(calls).toEqual(["audit", "start 7", "advance", "end"]);
  });
});
