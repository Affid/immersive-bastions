import { afterEach, describe, expect, it, vi } from "vitest";
import { adoption } from "../../src/foundry/adoption-chunk.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { memoryGmState, NEW_GM_STATE } from "../../src/foundry/gm-state.ts";
import { migrateBastions } from "../../src/foundry/migration.ts";
import { holdOf } from "../../src/foundry/room-store.ts";
import { auditInQueue } from "../../src/foundry/start-deps.ts";
import {
  characterQueue,
  consoleEnv,
  gmActions,
  startEarly,
  startModule,
  turnDeps,
  type StartEnv,
} from "../../src/foundry/start.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
  FakeItem,
  storageOf,
  type FakeWorld,
} from "../fakes.ts";

// The login's check of a character's rooms, watched but run as it is.
vi.mock(import("../../src/foundry/start-deps.ts"), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, auditInQueue: vi.fn(actual.auditInQueue) };
});

const M = "immersive-bastions";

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
    settings: { register: vi.fn(), get: vi.fn(), set: vi.fn() },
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
    migration: vi.fn(() => Promise.resolve(migrateBastions)),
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
      "renderApplicationV2",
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

  it("meets a running bastion with one card for the GMs, not a card per room", async () => {
    // Arrange: dnd5e ran this character's Smithy with no module
    const ctx = env();
    characterWithFacility(ctx.world, "smithy", {
      progress: { value: 2, max: 7, order: "craft", paid: false },
      craft: { item: "Item.sword", quantity: 1 },
    });
    ctx.world.documents.set("Item.sword", { type: "weapon", system: {} });
    ctx.start = {
      ...ctx.start,
      costLookups: {
        ...ctx.start.costLookups,
        craftCost: () => Promise.resolve({ gold: 7, days: 7 }),
      },
    };

    // Act
    startModule(ctx.start);
    await flush();
    await flush();

    // Assert: held, and one adoption card naming the character
    const cards = ctx.world.messages.map(
      (m) =>
        (m as { flags?: Record<string, { card?: string }> }).flags?.[M]?.card,
    );
    expect(cards).toEqual(["adopt"]);
    expect(JSON.stringify(ctx.world.messages[0])).toContain("1");
  });

  it("still sends that card when a later startup step fails", async () => {
    // Arrange: hiring for the Smithy's empty slot fails
    const ctx = env();
    characterWithFacility(ctx.world, "smithy", {
      progress: { value: 2, max: 7, order: "craft", paid: false },
      craft: { item: "Item.sword", quantity: 1 },
      hirelings: { value: [], max: 1 },
    });
    ctx.world.documents.set("Item.sword", { type: "weapon", system: {} });
    const port = ctx.world.port;
    ctx.start = {
      ...ctx.start,
      port: {
        ...port,
        createActor: (data) =>
          (data as { type?: string }).type === "npc"
            ? Promise.reject(new Error("no"))
            : port.createActor(data),
      },
      costLookups: {
        ...ctx.start.costLookups,
        craftCost: () => Promise.resolve({ gold: 7, days: 7 }),
      },
    };

    // Act
    startModule(ctx.start);
    await flush();
    await flush();

    // Assert
    const cards = ctx.world.messages.map(
      (m) =>
        (m as { flags?: Record<string, { card?: string }> }).flags?.[M]?.card,
    );
    expect(cards).toEqual(["adopt"]);
    expect(ctx.start.onError).toHaveBeenCalled();
  });

  it("posts no card for a character met with nothing to decide", async () => {
    const ctx = env();
    characterWithFacility(ctx.world);
    startModule(ctx.start);
    await flush();
    await flush();
    expect(ctx.world.messages).toHaveLength(0);
  });

  it("posts no adoption card when every bastion already existed", async () => {
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    await ensureStorage(ctx.world, character);
    startModule(ctx.start);
    await flush();
    expect(ctx.world.messages).toHaveLength(0);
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
    expect(ctx.start.migration).toHaveBeenCalledTimes(1);
    expect(ctx.world.actors.filter((a) => a.type === "group")).toEqual([old]);
    expect(old.ownership).toMatchObject({ player1: 2 });
  });

  it("loads the migration only when a bastion has an old schema", async () => {
    // Arrange: a bastion made at the current schema
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    await ensureStorage(ctx.world, character);

    // Act
    startModule(ctx.start);
    await flush();

    // Assert
    expect(ctx.start.migration).not.toHaveBeenCalled();
  });

  it("reports a migration that can't load, and starts the rest", async () => {
    // Arrange: a schema 1 bastion, and a second character with none
    const ctx = env();
    const failure = new Error("chunk failed");
    const start = {
      ...ctx.start,
      migration: vi.fn(() => Promise.reject(failure)),
    };
    const { character } = characterWithFacility(ctx.world);
    const old = new FakeActor({
      type: "group",
      flags: {
        "immersive-bastions": { ownerUuid: character.uuid, schemaVersion: 1 },
      },
    });
    ctx.world.actors.push(old);
    await character.setFlag("immersive-bastions", "bastionActor", old.id);
    const other = characterWithFacility(ctx.world).character;

    // Act
    startModule(start);
    await flush();
    await flush();

    // Assert: the error is logged, and the other character got a bastion
    expect(start.onError).toHaveBeenCalledWith(failure);
    expect(other.getFlag("immersive-bastions", "bastionActor")).toBeDefined();
  });

  it("leaves a bastion its migration couldn't reach out of the rest of the start", async () => {
    // Arrange: a schema 1 bastion whose room has a hireling slot to fill
    const ctx = env();
    const start = {
      ...ctx.start,
      migration: vi.fn(() => Promise.reject(new Error("chunk failed"))),
    };
    const { character } = characterWithFacility(ctx.world, "smithy", {
      hirelings: { value: [], max: 1 },
    });
    const old = new FakeActor({
      type: "group",
      flags: {
        "immersive-bastions": { ownerUuid: character.uuid, schemaVersion: 1 },
      },
    });
    ctx.world.actors.push(old);
    await character.setFlag("immersive-bastions", "bastionActor", old.id);

    // Act
    startModule(start);
    await flush();
    await flush();

    // Assert: nobody hired for it, as if met for the first time
    const hired = ctx.world.actors.filter(
      (a) => a.getFlag("immersive-bastions", "role") === "hireling",
    );
    expect(hired).toEqual([]);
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

  it("sets up a character made with its facilities, for which Foundry fires no createItem (docs/PLAN.md 13, item 355)", async () => {
    // Arrange: a copy or an import comes with its facilities; one was
    // staffed on the character it came from, so it keeps its staff
    const ctx = env();
    startModule(ctx.start);
    await flush();
    const { character, facility } = characterWithFacility(ctx.world, "smithy", {
      hirelings: { value: [], max: 1 },
    });
    const copied = character.addItem({
      name: "Library",
      type: "facility",
      flags: { [M]: { staffed: true } },
      system: {
        type: { value: "special", subtype: "library" },
        hirelings: { value: ["Actor.theirs"], max: 1 },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
      },
    });
    const hired = (item: { system: Record<string, unknown> }) =>
      (item.system.hirelings as { value: string[] }).value;

    // Act
    ctx.call("createActor", character, {}, "player1");
    await flush();
    await flush();

    // Assert
    const storage = storageOf(ctx.world, character);
    expect(
      storage?.items.filter((i) => i.type === "container").map((i) => i.name),
    ).toEqual(["Smithy", "Library"]);
    expect(hired(facility)).toHaveLength(1);
    expect(hired(copied)).toEqual(["Actor.theirs"]);
    expect(ctx.start.onError).not.toHaveBeenCalled();
  });

  it("checks the running orders of a character made with its facilities at once, as a login does", async () => {
    // Arrange: a copy whose Smithy crafts a 7 gp sword its own bastion
    // never recorded
    const ctx = env();
    ctx.world.documents.set("Item.sword", { type: "weapon", system: {} });
    ctx.start = {
      ...ctx.start,
      costLookups: {
        ...ctx.start.costLookups,
        craftCost: () => Promise.resolve({ gold: 7, days: 7 }),
      },
    };
    startModule(ctx.start);
    await flush();
    const { character, facility } = characterWithFacility(ctx.world, "smithy", {
      progress: { value: 2, max: 7, order: "craft", paid: false },
      craft: { item: "Item.sword", quantity: 1 },
    });

    // Act
    ctx.call("createActor", character, {}, "player1");

    // Assert: held at once, with the usual card for the GMs
    await vi.waitFor(() => {
      expect(holdOf(storageOf(ctx.world, character), facility.id)).toEqual(
        expect.objectContaining({ costGp: 7 }),
      );
    });
    const cards = ctx.world.messages.map(
      (m) =>
        (m as { flags?: Record<string, { card?: string }> }).flags?.[M]?.card,
    );
    expect(cards).toEqual(["hold"]);
    expect(ctx.start.onError).not.toHaveBeenCalled();
  });

  it("checks no orders for a character made without facilities", async () => {
    // Arrange
    const ctx = env();
    startModule(ctx.start);
    await flush();
    vi.mocked(auditInQueue).mockClear();
    const newcomer = new FakeActor({ name: "Newcomer", type: "character" });

    // Act
    ctx.call("createActor", newcomer, {}, "gm1");
    await flush();

    // Assert
    expect(auditInQueue).not.toHaveBeenCalled();
  });

  it("leaves a character made without facilities, and other actors, alone", async () => {
    const ctx = env();
    startModule(ctx.start);
    await flush();
    const before = ctx.world.actors.length;
    const npc = new FakeActor({ name: "Guard", type: "npc" });
    npc.addItem({
      name: "Smithy",
      type: "facility",
      system: { type: { value: "special", subtype: "smithy" } },
    });
    const newcomer = new FakeActor({ name: "Newcomer", type: "character" });

    ctx.call("createActor", npc, {}, "gm1");
    ctx.call("createActor", newcomer, {}, "gm1");
    await flush();

    expect(ctx.world.actors).toHaveLength(before);
  });

  it("leaves a new character's bastion to the GM's client", async () => {
    const ctx = env();
    ctx.world.gm = false;
    startModule(ctx.start);
    await flush();
    const { character } = characterWithFacility(ctx.world);

    ctx.call("createActor", character, {}, "player1");
    await flush();

    expect(storageOf(ctx.world, character)).toBeUndefined();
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

/** A book's Kundarak Vault as it comes: Trade set at 0 of 7, by nobody. */
const READY_VAULT = {
  type: { value: "special", subtype: "" },
  identifier: "kundarak-vault",
  progress: { value: 0, max: 7, order: "trade", paid: false },
};

describe("startModule and a facility that comes with its order set", () => {
  it("creates it idle on the creating client, with no second update", () => {
    // Arrange: a player's client adds the book's Vault
    const ctx = env();
    ctx.world.gm = false;
    startModule(ctx.start);
    const { facility } = characterWithFacility(ctx.world, "", READY_VAULT);

    // Act
    ctx.call("preCreateItem", facility, {}, {}, "player1");

    // Assert
    expect(facility.system.progress).toEqual({
      value: 0,
      max: null,
      order: "",
      paid: false,
    });
    expect(facility.system).toMatchObject({ identifier: "kundarak-vault" });
    expect(facility.updates).toEqual([]);
  });

  it("leaves a facility the character already has as it is (adoption's case)", async () => {
    // Arrange: dnd5e ran the Vault without the module
    const ctx = env();
    const { character, facility } = characterWithFacility(
      ctx.world,
      "",
      READY_VAULT,
    );

    // Act: the GM's first login, then another facility added
    startModule(ctx.start);
    await flush();
    const added = character.addItem({
      name: "Smithy",
      type: "facility",
      system: { progress: { value: 0, max: null, order: "", paid: false } },
    });
    ctx.call("preCreateItem", added, {}, {}, "gm1");
    await flush();

    // Assert: only a creation is cleared
    expect(facility.system.progress).toMatchObject({
      value: 0,
      max: 7,
      order: "trade",
    });
  });

  it.each([
    ["an order under way", { value: 3, max: 7, order: "trade", paid: true }],
    ["an order with no days", { value: 0, max: null, order: "empower" }],
  ])("keeps a facility added with %s", (_name, progress) => {
    // Arrange
    const ctx = env();
    startModule(ctx.start);
    const { facility } = characterWithFacility(ctx.world, "", { progress });

    // Act
    ctx.call("preCreateItem", facility, {}, {}, "gm1");

    // Assert
    expect(facility.system.progress).toEqual(progress);
  });

  it("keeps a ready-made order on an item that isn't a character's facility", () => {
    // Arrange: the Vault made in the Items directory, and loot on a character
    const ctx = env();
    startModule(ctx.start);
    const loose = new FakeItem({ type: "facility", system: READY_VAULT });
    const { character } = characterWithFacility(ctx.world);
    const loot = character.addItem({ type: "loot", system: READY_VAULT });

    // Act
    ctx.call("preCreateItem", loose, {}, {}, "gm1");
    ctx.call("preCreateItem", loot, {}, {}, "gm1");

    // Assert
    expect(loose.system.progress).toMatchObject({ max: 7, order: "trade" });
    expect(loot.system.progress).toMatchObject({ max: 7, order: "trade" });
  });
});

/** A character with a Teleportation Circle whose caster has 10 days left. */
async function visited(world: FakeWorld) {
  const { character } = characterWithFacility(world, "smithy", {
    defenders: { value: ["Actor.d1"], max: 12 },
  });
  character.addItem({
    _id: "circleRoom000001",
    name: "Circle",
    type: "facility",
    system: {
      type: { value: "special", subtype: "teleportationCircle" },
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null, quantity: 1 },
      disabled: false,
    },
  });
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag("immersive-bastions", "visits", {
    circleRoom000001: { daysLeft: 10 },
  });
  return { character, bastion };
}

describe("startModule and the circle's visits", () => {
  it("takes an advance's days off a visit before the rooms move", async () => {
    // Arrange
    const ctx = env();
    const { character, bastion } = await visited(ctx.world);
    const original = ctx.bastion.advanceAllFacilities;
    let atAdvance: unknown;
    original.mockImplementation(() => {
      atAdvance = structuredClone(
        bastion.getFlag("immersive-bastions", "visits"),
      );
      return Promise.resolve({});
    });
    startModule(ctx.start);
    await flush();

    // Act
    await ctx.start.bastion.advanceAllFacilities(character, { duration: 7 });

    // Assert
    expect(atAdvance).toEqual({ circleRoom000001: { daysLeft: 3 } });
  });

  it("ends the visits when the bastion is attacked", async () => {
    // Arrange: the d100 says attack; six dice, none a 1; events apply at
    // once ("Confirm event effects" off)
    const ctx = env();
    const start: StartEnv = {
      ...ctx.start,
      settings: {
        ...ctx.start.settings,
        get: (_ns, key) => (key === "confirmEvents" ? false : undefined),
      },
    };
    const { character, bastion } = await visited(ctx.world);
    ctx.world.rolls.push([52], [2, 3, 4, 5, 6, 6]);

    // Act
    await turnDeps(start).rollEvent(character);

    // Assert
    expect(bastion.getFlag("immersive-bastions", "visits")).toBeUndefined();
    expect(JSON.stringify(ctx.world.messages)).toContain(
      "immersive-bastions.circle.attacked",
    );
  });
});

describe("gmActions and the adoption wizard", () => {
  it("answers the wizard's Apply only when its chunk can be loaded", () => {
    const ctx = env();
    expect(gmActions(ctx.start)).not.toHaveProperty("adopt");
    const withChunk = {
      ...ctx.start,
      adoption: () => Promise.resolve(adoption),
    };
    expect(gmActions(withChunk)).toHaveProperty("adopt");
  });
});

describe("gmActions and a free hireling place", () => {
  it("hires for the owner on the GM's client, through its services", async () => {
    // Arrange
    const ctx = env();
    const { character, facility } = characterWithFacility(ctx.world, "smithy", {
      hirelings: { value: [], max: 1 },
    });
    ctx.world.documents.set(character.uuid, character);
    await ensureStorage(ctx.world, character);
    const raw = { characterUuid: character.uuid, roomId: facility.id };

    // Act
    const prepared = gmActions(ctx.start).staffAdd?.(raw, {
      id: "player1",
      isGM: false,
    });
    const answer =
      prepared && "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(answer).toEqual({ ok: true, value: "hired" });
    expect(facility.system.hirelings).toMatchObject({
      value: [expect.stringMatching(/^Actor\./)],
    });
  });
});

describe("gmActions and the purse's coins", () => {
  it("moves coins from the purse to the character through the GM's services", async () => {
    // Arrange
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    ctx.world.documents.set(character.uuid, character);
    const bastion = await ensureStorage(ctx.world, character);
    await bastion.update({ "system.currency.gp": 9 });
    const raw = { characterUuid: character.uuid, coins: { gp: 4 } };

    // Act
    const prepared = gmActions(ctx.start).takeCoins?.(raw, {
      id: "player1",
      isGM: false,
    });
    const answer =
      prepared && "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(answer).toEqual({ ok: true, value: "taken" });
    expect(bastion.system.currency).toMatchObject({ gp: 5 });
    expect(character.system.currency).toMatchObject({ gp: 4 });
  });
});

describe("gmActions and the circle's caster", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("casts a spell for the owner on the GM's client, through its services", async () => {
    // Arrange: a cantrip without costly components, in a world without
    // dnd5e's lists, from a pack the player sees but doesn't own
    const ctx = env();
    const { character, bastion } = await visited(ctx.world);
    ctx.world.documents.set(character.uuid, character);
    const spell = new FakeItem({
      name: "Light",
      type: "spell",
      pack: "dnd5e.spells",
      system: { level: 0, materials: { value: "a firefly" } },
    });
    const sees = (_user: unknown, level: string) => level !== "OWNER";
    vi.stubGlobal("game", {
      packs: { get: () => ({ testUserPermission: sees }) },
      users: { get: (id: string) => ({ id }) },
    });
    ctx.world.documents.set(spell.uuid, spell);
    const raw = {
      characterUuid: character.uuid,
      facilityId: "circleRoom000001",
      spellUuid: spell.uuid,
    };

    // Act
    const prepared = gmActions(ctx.start).circleCast?.(raw, {
      id: "player1",
      isGM: false,
    });
    const answer =
      prepared && "run" in prepared ? await prepared.run() : prepared;

    // Assert
    expect(answer).toEqual({ ok: true, value: "cast" });
    expect(bastion.getFlag("immersive-bastions", "visits")).toEqual({});
    expect(JSON.stringify(ctx.world.messages)).toContain(
      "immersive-bastions.circle.noList",
    );
  });
});

describe("startModule and a recruit that needs the GM's chunk", () => {
  /** A Teleportation Circle's recruit, finished before the restart. */
  async function recruited(world: FakeWorld) {
    const { character, facility } = characterWithFacility(
      world,
      "teleportationCircle",
    );
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag("immersive-bastions", "deliveries", {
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
    return { facility, bastion };
  }

  it("keeps the record when the chunk can't load, to try at the next start", async () => {
    // Arrange
    const ctx = env();
    const { facility, bastion } = await recruited(ctx.world);
    const failure = new Error("chunk failed");
    vi.mocked(ctx.start.services).mockRejectedValue(failure);

    // Act
    startModule(ctx.start);
    await flush();

    // Assert
    expect(ctx.start.onError).toHaveBeenCalledWith(failure);
    const records = bastion.getFlag(
      "immersive-bastions",
      "deliveries",
    ) as Record<string, Record<string, { delivered: number }>>;
    expect(records[facility.id]?.done?.delivered).toBe(0);
  });

  it("hands the recruit only what it needs", async () => {
    // Arrange
    const ctx = env();
    const { facility } = await recruited(ctx.world);
    const circleDone = vi.fn(() => Promise.resolve());
    vi.mocked(ctx.start.services).mockResolvedValue({
      ...gmServices,
      circleDone,
    });

    // Act
    startModule(ctx.start);
    await flush();

    // Assert
    expect(circleDone).toHaveBeenCalledTimes(1);
    const [[room, deps]] = circleDone.mock.calls as unknown as [
      [unknown, object],
    ];
    expect(room).toBe(facility);
    expect(Object.keys(deps).sort()).toEqual([
      "autoStaff",
      "port",
      "recipients",
      "services",
      "turnOf",
    ]);
  });
});

describe("startModule and the GM's services", () => {
  it("loads them in the background once on a GM's client", async () => {
    const { start } = env();

    startModule(start);
    await flush();

    expect(start.services).toHaveBeenCalledTimes(1);
  });

  it("files the module's actors at the active GM's login", async () => {
    // Arrange
    const ctx = env();
    const { character } = characterWithFacility(ctx.world);
    const fileAll = vi.fn(() => Promise.resolve());
    const start: StartEnv = {
      ...ctx.start,
      services: vi.fn<LoadServices>(() =>
        Promise.resolve({ ...gmServices, fileAll }),
      ),
    };

    // Act
    startModule(start);
    await flush();
    await flush();

    // Assert
    expect(fileAll).toHaveBeenCalledWith(
      [character],
      start.port,
      start.onError,
    );
  });

  it("staffs at the active GM's login only a facility never staffed, so freed places stay free", async () => {
    // Arrange: one facility built while no GM was on, one staffed before
    // and emptied by dismissals, one with a hireling and a freed place
    const ctx = env();
    const { character, facility: fresh } = characterWithFacility(
      ctx.world,
      "smithy",
      { hirelings: { value: [], max: 1 } },
    );
    const special = (subtype: string, hirelings: object, flags = {}) =>
      character.addItem({
        name: subtype,
        type: "facility",
        flags,
        system: { type: { value: "special", subtype }, hirelings },
      });
    const emptied = special(
      "library",
      { value: [], max: 1 },
      { [M]: { staffed: true } },
    );
    const freed = special("garden", { value: ["Actor.kept"], max: 2 });
    const hired = (item: { system: Record<string, unknown> }) =>
      (item.system.hirelings as { value: string[] }).value.length;

    // Act
    startModule(ctx.start);
    await flush();
    await flush();

    // Assert
    expect([hired(fresh), hired(emptied), hired(freed)]).toEqual([1, 0, 1]);
    expect(fresh.getFlag(M, "staffed")).toBe(true);
  });

  it("raises the Storehouses to their owners' levels at the active GM's login", async () => {
    // Arrange
    const ctx = env();
    const { character } = characterWithFacility(ctx.world, "storehouse");
    const raiseAllStorehouses = vi.fn(() => Promise.resolve());
    const start: StartEnv = {
      ...ctx.start,
      services: vi.fn<LoadServices>(() =>
        Promise.resolve({ ...gmServices, raiseAllStorehouses }),
      ),
    };

    // Act
    startModule(start);
    await flush();
    await flush();

    // Assert
    expect(raiseAllStorehouses).toHaveBeenCalledWith(
      [character],
      start.onError,
    );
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

describe("startModule and the GM's state of deleted bastions", () => {
  /** Foundry takes the actor out of the world before the hook runs. */
  function deleteActor(ctx: ReturnType<typeof env>, actor: FakeActor): void {
    ctx.world.actors.splice(ctx.world.actors.indexOf(actor), 1);
    ctx.call("deleteActor", actor, {}, "gm1");
  }

  it("drops a deleted bastion actor's entry, as the active GM", async () => {
    // Arrange: a bastion with a turn counted
    const ctx = env();
    characterWithFacility(ctx.world);
    startModule(ctx.start);
    await flush();
    const bastion = ctx.world.actors.find((a) => a.type === "group");
    if (!bastion) throw new Error("no bastion actor");
    await ctx.start.gmState.update(bastion.id, { turn: 3 });

    // Act
    deleteActor(ctx, bastion);
    await flush();

    // Assert
    expect(ctx.start.gmState.get(bastion.id)).toBe(NEW_GM_STATE);
  });

  it("leaves the entry to the active GM's client", async () => {
    // Arrange
    const ctx = env();
    ctx.world.gm = false;
    const bastion = new FakeActor({ name: "Keep", type: "group" });
    ctx.world.actors.push(bastion);
    await ctx.start.gmState.update(bastion.id, { turn: 3 });
    startModule(ctx.start);

    // Act
    deleteActor(ctx, bastion);
    await flush();

    // Assert
    expect(ctx.start.gmState.get(bastion.id).turn).toBe(3);
  });

  it("drops at startup the entries of bastions deleted before", async () => {
    // Arrange: a world with no bastions left, and an invalid actor
    const ctx = env();
    ctx.world.invalidActorIds.add("broken");
    await ctx.start.gmState.update("gone", { turn: 2 });
    await ctx.start.gmState.update("broken", { walled: true });

    // Act
    startModule(ctx.start);
    await flush();

    // Assert: an actor Foundry can't load keeps its state
    expect(ctx.start.gmState.get("gone")).toBe(NEW_GM_STATE);
    expect(ctx.start.gmState.get("broken").walled).toBe(true);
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
