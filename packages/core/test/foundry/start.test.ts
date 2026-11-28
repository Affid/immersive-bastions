import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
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
