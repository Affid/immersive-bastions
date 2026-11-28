import { describe, expect, it, vi } from "vitest";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  characterQueue,
  consoleEnv,
  startEarly,
  startModule,
  type StartEnv,
} from "../../src/foundry/start.ts";
import {
  characterWithFacility,
  fakeWorld,
  FakeActor,
  storageOf,
} from "../fakes.ts";

type Listener = (...args: never[]) => unknown;

function env(world = fakeWorld()) {
  const listeners = new Map<string, Listener[]>();
  const bastion = {
    advanceTurn: vi.fn(() => Promise.resolve({})),
    advanceAllFacilities: vi.fn(() => Promise.resolve({})),
  };
  const start: StartEnv = {
    port: world.port,
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    bastion: bastion,
    settings: { register: vi.fn(), get: vi.fn() },
    messages: () => [],
    isGM: () => true,
    isOwner: () => false,
    rerender: vi.fn(),
    dmgTables: () => Promise.resolve([]),
    presetSource: {
      scenes: () => [],
      modifyBatch: vi.fn(() => Promise.resolve([])),
      selected: () => [],
    },
    canvas: () => undefined,
    pixi: () => undefined,
    gmState: memoryGmState(),
    canUserManage: () => true,
    gmOnline: () => true,
    recipients: () => [],
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    costLookups: {
      craftCost: () => Promise.resolve(undefined),
      livestockWorth: () => Promise.resolve(0),
      facilitySizes: () => [],
      orderDays: () => undefined,
    },
    gmIds: () => ["gm1"],
    services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
    onError: vi.fn(),
  };
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? [])
      (fn as (...a: unknown[]) => unknown)(...args);
  };
  return { world, start, listeners, bastion, call };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("startEarly", () => {
  it("listens to chat rendering before the chat log draws", () => {
    const { start, listeners } = env();

    startEarly(start);

    expect([...listeners.keys()]).toEqual([
      "renderChatMessageHTML",
      "dnd5e.renderChatMessage",
      "updateActor",
    ]);
  });
});

describe("startModule", () => {
  it("wraps dnd5e's bastion and listens to the order pipeline", () => {
    const { start, listeners, bastion } = env();
    const original = bastion.advanceTurn;

    startModule(start);

    expect(
      Object.getOwnPropertyDescriptor(start.bastion, "advanceTurn")?.value,
    ).not.toBe(original);
    expect(listeners.has("dnd5e.preUseActivity")).toBe(true);
    expect(listeners.has("createItem")).toBe(true);
  });

  it("gives every character with facilities a bastion actor, as the GM", async () => {
    // Arrange
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    ctx.world.actors.push(
      new FakeActor({ name: "No bastion", type: "character" }),
    );

    // Act
    startModule(ctx.start);
    await flush();

    // Assert
    expect(storageOf(ctx.world, character)).toBeDefined();
    expect(ctx.world.actors.filter((a) => a.type === "group")).toHaveLength(1);
  });

  it("migrates a schema 1 bastion before it looks for bastions", async () => {
    // Arrange: players owned their bastion before schema 2
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    const old = new FakeActor({
      type: "group",
      ownership: { default: 0, player1: 3 },
      flags: {
        "immersive-bastions": { ownerUuid: character.uuid, schemaVersion: 1 },
      },
    });
    ctx.world.actors.push(old);
    await character.setFlag("immersive-bastions", "bastionActor", old.id);

    // Act
    startModule(ctx.start);
    await flush();

    // Assert
    expect(ctx.world.actors.filter((a) => a.type === "group")).toEqual([old]);
    expect(old.ownership).toMatchObject({ player1: 2 });
  });

  it("checks the rooms before an advance in the character's queue", async () => {
    // Arrange: a request for the character is still running
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    const original = ctx.bastion.advanceAllFacilities;
    startModule(ctx.start);
    await flush();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const busy = characterQueue(character.uuid, () => gate);

    // Act
    const advanced = ctx.start.bastion.advanceAllFacilities(character, {
      duration: 7,
    });
    await flush();
    const before = original.mock.calls.length;
    release();
    await Promise.all([busy, advanced]);

    // Assert: no room moved until the request was done
    expect(before).toBe(0);
    expect(original).toHaveBeenCalledTimes(1);
  });

  it("leaves that to the GM on a player's client", async () => {
    const ctx = env();
    ctx.world.gm = false;
    const { character } = characterWithFacility(ctx.world);

    startModule(ctx.start);
    await flush();

    expect(storageOf(ctx.world, character)).toBeUndefined();
  });

  it("gives a new facility its room container", async () => {
    // Arrange
    const ctx = env();
    startModule(ctx.start);
    const { character, facility } = characterWithFacility(ctx.world);

    // Act
    ctx.call("createItem", facility);
    await flush();

    // Assert
    const storage = storageOf(ctx.world, character);
    expect(storage?.items.find((i) => i.type === "container")?.name).toBe(
      "Smithy",
    );
  });

  it("deletes a hireling its owner dismissed, on the GM's client", async () => {
    // Arrange: a hireling with no room left, marked departed by its owner
    const ctx = env();
    startModule(ctx.start);
    const { character } = characterWithFacility(ctx.world);
    ctx.world.documents.set(character.uuid, character);
    const hireling = new FakeActor({
      name: "Alden",
      type: "npc",
      ownership: { ...character.ownership },
      flags: {
        "immersive-bastions": {
          ownerUuid: character.uuid,
          role: "hireling",
          status: "departed",
        },
      },
    });
    ctx.world.actors.push(hireling);

    // Act
    ctx.call(
      "updateActor",
      hireling,
      { flags: { "immersive-bastions": { status: "departed" } } },
      {},
      "player1",
    );
    await flush();

    // Assert
    expect(hireling.deleted).toBe(true);
  });
});

describe("startModule and the GM's services", () => {
  it("loads them in the background once on a GM's client", async () => {
    const { start } = env();

    startModule(start);
    await flush();

    expect(start.services).toHaveBeenCalledTimes(1);
  });

  it("never loads them on a player's client", async () => {
    // Arrange
    const ctx = env();
    ctx.world.gm = false;
    const player: StartEnv = { ...ctx.start, isGM: () => false };

    // Act
    startModule(player);
    await flush();

    // Assert
    expect(player.services).not.toHaveBeenCalled();
  });

  it("only logs a failed load", async () => {
    // Arrange
    const error = new Error("offline");
    const ctx = env();
    const failing: StartEnv = {
      ...ctx.start,
      services: vi.fn<LoadServices>(() => Promise.reject(error)),
    };

    // Act
    startModule(failing);
    await flush();

    // Assert
    expect(failing.onError).toHaveBeenCalledWith(error);
  });

  it("raises a facility's slots when it is enlarged", async () => {
    // Arrange: a Pub after startup, enlarged to Vast
    const ctx = env();
    startModule(ctx.start);
    await flush();
    const { facility } = characterWithFacility(ctx.world, "pub", {
      size: "vast",
      hirelings: { value: [], max: 1 },
    });

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(facility.system.hirelings).toMatchObject({ max: 4 });
  });
});

describe("consoleEnv", () => {
  const ui = {
    applicationBase: () => undefined,
    document: () => undefined,
    bastionsEnabled: () => true,
  };

  it("advances the turn with dnd5e's own confirmation", async () => {
    // Arrange
    const { start } = env();
    const confirmAdvance = vi.fn(() => Promise.resolve(true));
    const withButton = {
      ...start,
      bastion: { ...start.bastion, confirmAdvance },
    };

    // Act
    const result = await consoleEnv(withButton, ui).deps.advance();

    // Assert
    expect(result).toBe(true);
    expect(confirmAdvance).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a dnd5e without that call", async () => {
    const { start } = env();

    expect(await consoleEnv(start, ui).deps.advance()).toBe(false);
  });

  it("reads the module's settings when asked", () => {
    const { start } = env();

    expect(consoleEnv(start, ui).deps.settings().autoMaintain).toBe(true);
  });
});
