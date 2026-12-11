import type { GardenChange } from "../../src/domain/modes.ts";
import { describe, expect, it, vi } from "vitest";
import type { ResearchNote } from "../../src/domain/research.ts";
import { MAX_QUEUE } from "../../src/domain/week-plan.ts";
import {
  orderLabel,
  queueableActivities,
  queueOrder,
  type QueueDeps,
} from "../../src/foundry/queue-order.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { readPlan } from "../../src/foundry/week-plan-store.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

/** dnd5e's order dialog: answers with `next`, or is closed when null. */
class FakeDialog {
  static next: object | null = null;
  static failure: Error | null = null;
  static opened = 0;
  _prepareFooterContext(context: object): Promise<object> {
    return Promise.resolve(context);
  }
  static create(_activity: unknown, config: object): Promise<object> {
    FakeDialog.opened += 1;
    if (FakeDialog.failure) return Promise.reject(FakeDialog.failure);
    // dnd5e rejects with nothing when the dialog is closed.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    if (!FakeDialog.next) return Promise.reject();
    return Promise.resolve({ ...config, ...FakeDialog.next });
  }
}

function activity(id: string, order: string) {
  return {
    id,
    type: "order",
    order,
    metadata: { usage: { dialog: FakeDialog } },
  };
}

async function setup(settings: Partial<ModuleSettings> = {}, canManage = true) {
  FakeDialog.next = {
    costs: { days: 7, gold: 15 },
    craft: { item: "Item.sword" },
  };
  FakeDialog.failure = null;
  FakeDialog.opened = 0;
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy");
  // Set after creation: the fake clones system data, and can't clone a class.
  facility.system.activities = new Map([
    ["craftOrder000000", activity("craftOrder000000", "craft")],
    ["maintain00000000", activity("maintain00000000", "maintain")],
    [
      "notAnOrder000000",
      { ...activity("notAnOrder000000", "craft"), type: "utility" },
    ],
  ]);
  const bastion = await ensureStorage(world, character);
  world.documents.set("Item.sword", {
    name: "Longsword",
    type: "weapon",
    system: {},
  });
  const deps: QueueDeps = {
    port: world.port,
    serial: createSerializer(),
    canManage: () => canManage,
    settings: () => ({ ...DEFAULT_SETTINGS, enforceCaps: false, ...settings }),
    categoryOf: () => undefined,
  };
  const room = facility as unknown as FacilityItem;
  return { world, character, facility: room, bastion, deps };
}

describe("queueableActivities", () => {
  it("lists the room's orders that can be queued", async () => {
    const { facility } = await setup();

    expect(queueableActivities(facility)).toEqual([
      { activityId: "craftOrder000000", order: "craft" },
    ]);
  });

  it("lists the recruits whose choice is asked when queued too", () => {
    // Arrange: a Menagerie and a War Room, each with a recruit order
    const world = fakeWorld();
    const recruit = { id: "recruit", type: "order", order: "recruit" };
    const activities = {
      get: () => recruit,
      values: () => [recruit],
    };
    const menagerie = characterWithFacility(world, "menagerie").facility;
    const warRoom = characterWithFacility(world, "warRoom").facility;
    menagerie.system.activities = activities;
    warRoom.system.activities = activities;

    // Act and assert
    for (const room of [menagerie, warRoom])
      expect(queueableActivities(room as unknown as FacilityItem)).toEqual([
        { activityId: "recruit", order: "recruit" },
      ]);
  });

  it("leaves out Enlarge once the room is Vast, as dnd5e refuses it, and only that", async () => {
    // Arrange: a Smithy with Craft and Enlarge, busy and shut down
    const { facility } = await setup();
    const system = facility.system as unknown as Record<string, unknown>;
    const activities = system.activities as Map<string, object>;
    system.activities = new Map([
      ...activities,
      ["enlargeOrder0000", activity("enlargeOrder0000", "enlarge")],
    ]);
    system.progress = { value: 2, max: 7, order: "craft", paid: true };
    system.disabled = true;
    const enlarge = { activityId: "enlargeOrder0000", order: "enlarge" };
    const craft = { activityId: "craftOrder000000", order: "craft" };

    // Act
    system.size = "roomy";
    const roomy = queueableActivities(facility);
    system.size = "vast";
    const vast = queueableActivities(facility);

    // Assert
    expect(roomy).toEqual([craft, enlarge]);
    expect(vast).toEqual([craft]);
  });

  it("lists nothing for a room without activities", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world);

    expect(queueableActivities(facility as unknown as FacilityItem)).toEqual(
      [],
    );
  });
});

describe("queueOrder", () => {
  it("saves the dialog's choice in the room's plan, without issuing it", async () => {
    // Arrange
    const { character, facility, deps } = await setup();

    // Act
    const outcome = await queueOrder(
      character,
      facility,
      "craftOrder000000",
      deps,
    );

    // Assert
    expect(outcome).toBe("queued");
    const queue = readPlan(character).plan[facility.id]?.queue;
    expect(queue).toEqual([
      {
        id: expect.any(String) as string,
        activityId: "craftOrder000000",
        order: "craft",
        config: { costs: { days: 7, gold: 15 }, craft: { item: "Item.sword" } },
        label: `DND5E.FACILITY.Orders.craft.inf: Longsword`,
      },
    ]);
    expect(facility.system.progress.max).toBeNull();
  });

  it("does nothing when the dialog is closed", async () => {
    // Arrange
    const { character, facility, deps } = await setup();
    FakeDialog.next = null;

    // Act
    const outcome = await queueOrder(
      character,
      facility,
      "craftOrder000000",
      deps,
    );

    // Assert
    expect(outcome).toBe("cancelled");
    expect(readPlan(character).plan).toEqual({});
  });

  it("lets a real failure through", async () => {
    const { character, facility, deps } = await setup();
    FakeDialog.failure = new Error("Cannot activate");

    await expect(
      queueOrder(character, facility, "craftOrder000000", deps),
    ).rejects.toThrow("Cannot activate");
  });

  it("refuses a choice that doesn't check out", async () => {
    const { character, facility, deps } = await setup();
    FakeDialog.next = { costs: { days: 7, gold: -3 } };

    expect(
      await queueOrder(character, facility, "craftOrder000000", deps),
    ).toBe("invalid");
  });

  it("checks the crafting limits before saving", async () => {
    // Arrange: limits on, and an item they can't read
    const { character, facility, deps, world } = await setup({
      enforceCaps: true,
    });
    FakeDialog.next = {
      costs: { days: 7, gold: 15 },
      craft: { item: "Item.gone" },
    };

    // Act
    const outcome = await queueOrder(
      character,
      facility,
      "craftOrder000000",
      deps,
    );

    // Assert
    expect(outcome).toBe("refused");
    expect(world.notices.at(-1)?.message).toBe(`${M}.caps.unreadable`);
    expect(readPlan(character).plan).toEqual({});
  });

  it.each([
    ["maintain00000000", "a Maintain"],
    ["notAnOrder000000", "an activity that isn't an order"],
    ["missing000000000", "a missing activity"],
  ])("refuses %s (%s) without opening the dialog", async (id) => {
    const { character, facility, deps } = await setup();

    expect(await queueOrder(character, facility, id, deps)).toBe(
      "not-an-order",
    );
    expect(FakeDialog.opened).toBe(0);
  });

  it("refuses a full queue before opening the dialog", async () => {
    // Arrange
    const { character, facility, deps } = await setup();
    const entry = {
      activityId: "craftOrder000000",
      order: "research",
      config: { costs: { days: 7, gold: 0 } },
      label: "Research",
    };
    await character.setFlag(M, `weekPlan.${facility.id}`, {
      queue: Array.from({ length: MAX_QUEUE }, (_, i) => ({
        ...entry,
        id: `q${String(i)}`,
      })),
      repeat: [],
    });

    // Act
    const outcome = await queueOrder(
      character,
      facility,
      "craftOrder000000",
      deps,
    );

    // Assert
    expect(outcome).toBe("full");
    expect(FakeDialog.opened).toBe(0);
  });

  it("refuses someone who isn't an owner or a GM", async () => {
    const { character, facility, deps } = await setup({}, false);

    expect(
      await queueOrder(character, facility, "craftOrder000000", deps),
    ).toBe("forbidden");
  });

  it("says when the bastion isn't set up", async () => {
    // Arrange
    const { world, deps } = await setup();
    const fresh = characterWithFacility(world);

    // Act
    const outcome = await queueOrder(
      fresh.character,
      fresh.facility as unknown as FacilityItem,
      "craftOrder000000",
      deps,
    );

    // Assert
    expect(outcome).toBe("no-bastion");
  });
});

describe("orderLabel", () => {
  const port = fakeWorld().port;
  const costs = { days: 7, gold: 0 };

  it("names a harvest's item and how many", () => {
    const label = orderLabel(
      "harvest",
      { costs, craft: { item: "Item.gone", quantity: 3 } },
      port,
    );

    expect(label).toBe(
      `DND5E.FACILITY.Orders.harvest.inf: ${M}.console.unknownItem × 3`,
    );
  });

  it("says whether a trade buys or sells", () => {
    expect(orderLabel("trade", { costs, trade: { sell: true } }, port)).toBe(
      `DND5E.FACILITY.Orders.trade.inf: ${M}.plan.sell`,
    );
    expect(orderLabel("trade", { costs, trade: {} }, port)).toBe(
      `DND5E.FACILITY.Orders.trade.inf: ${M}.plan.buy`,
    );
  });

  it("uses the order's name for the rest, cut to a readable length", () => {
    const long = { ...port, localize: () => "x".repeat(300) };

    expect(orderLabel("research", { costs }, port)).toBe(
      "DND5E.FACILITY.Orders.research.inf",
    );
    expect(orderLabel("research", { costs }, long)).toHaveLength(120);
  });
});

describe("queueOrder's dialog labels", () => {
  it("opens dnd5e's dialog with nothing chosen and no consumption", async () => {
    // Arrange
    const { character, facility, deps } = await setup();
    const create = vi.spyOn(FakeDialog, "create");

    // Act
    await queueOrder(character, facility, "craftOrder000000", deps);

    // Assert
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ id: "craftOrder000000" }),
      { consume: false },
    );
    create.mockRestore();
  });
});

describe("queueing research at a lore room", () => {
  async function lore(
    subtype: string,
    note: ResearchNote | null,
    withAsk = true,
  ) {
    FakeDialog.next = { costs: { days: 7, gold: 0 } };
    FakeDialog.opened = 0;
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, subtype);
    facility.system.activities = new Map([
      ["research00000000", activity("research00000000", "research")],
    ]);
    await ensureStorage(world, character);
    const askNote = vi.fn(() => Promise.resolve(note));
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      ...(withAsk
        ? {
            outcomeAsk: () =>
              Promise.resolve({
                askNote,
                askDrinker: vi.fn(),
                askTrainees: vi.fn(),
                askGift: vi.fn(),
                askTheater: vi.fn(),
                askGarden: vi.fn(),
                askConstruct: vi.fn(),
              }),
          }
        : {}),
    };
    const room = facility as unknown as FacilityItem;
    return { character, room, deps, askNote };
  }

  it("asks the note instead of dnd5e's dialog and keeps it with the order", async () => {
    // Arrange
    const ctx = await lore("library", { kind: "lore", topic: "Vecna" });

    // Act
    const outcome = await queueOrder(
      ctx.character,
      ctx.room,
      "research00000000",
      ctx.deps,
    );

    // Assert
    expect(outcome).toBe("queued");
    expect(FakeDialog.opened).toBe(0);
    const [entry] = readPlan(ctx.character).plan[ctx.room.id]?.queue ?? [];
    expect(entry?.note).toEqual({ kind: "lore", topic: "Vecna" });
    expect(entry?.config).toEqual({ costs: { days: 7, gold: 0 } });
    expect(entry?.label).toContain("Vecna");
  });

  it("queues nothing when the question is closed or answered for another room", async () => {
    // Arrange
    const closed = await lore("library", null);
    const wrong = await lore("library", { kind: "trinket" });

    // Act
    const a = await queueOrder(
      closed.character,
      closed.room,
      "research00000000",
      closed.deps,
    );
    const b = await queueOrder(
      wrong.character,
      wrong.room,
      "research00000000",
      wrong.deps,
    );

    // Assert
    expect([a, b]).toEqual(["cancelled", "cancelled"]);
  });

  it("labels the trinket hunt and the spies' creature", async () => {
    // Arrange
    const trophy = await lore("trophyRoom", { kind: "trinket" });
    const pub = await lore("pub", { kind: "spies", creature: "Strahd" });

    // Act
    await queueOrder(
      trophy.character,
      trophy.room,
      "research00000000",
      trophy.deps,
    );
    await queueOrder(pub.character, pub.room, "research00000000", pub.deps);

    // Assert
    const label = (c: typeof trophy) =>
      readPlan(c.character).plan[c.room.id]?.queue[0]?.label ?? "";
    expect(label(trophy)).toContain("immersive-bastions.research.kind.trinket");
    expect(label(pub)).toContain("Strahd");
  });

  it("uses dnd5e's dialog, as before, when the dialogs aren't wired", async () => {
    // Arrange
    const ctx = await lore("library", null, false);

    // Act
    await queueOrder(ctx.character, ctx.room, "research00000000", ctx.deps);

    // Assert
    expect(FakeDialog.opened).toBe(1);
  });
});

describe("queueing the Noble Residence's Recruit", () => {
  it("asks the news, keeps it with the order, for the book's 14 days", async () => {
    // Arrange
    FakeDialog.opened = 0;
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      identifier: "lords-alliance-noble-residence",
    });
    facility.system.activities = new Map([
      ["recruit000000000", activity("recruit000000000", "recruit")],
    ]);
    await ensureStorage(world, character);
    const news = { kind: "news", who: "Zara", place: "Waterdeep" } as const;
    const askNote = vi.fn(() => Promise.resolve(news));
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      outcomeAsk: () =>
        Promise.resolve({
          askNote,
          askDrinker: vi.fn(),
          askTrainees: vi.fn(),
          askGift: vi.fn(),
          askTheater: vi.fn(),
          askGarden: vi.fn(),
          askConstruct: vi.fn(),
        }),
    };
    const room = facility as unknown as FacilityItem;

    // Act
    const outcome = await queueOrder(character, room, "recruit000000000", deps);

    // Assert
    expect(outcome).toBe("queued");
    expect(FakeDialog.opened).toBe(0);
    expect(askNote).toHaveBeenCalledWith(
      { room: facility.name, kinds: ["news"] },
      world.port,
    );
    const [entry] = readPlan(character).plan[room.id]?.queue ?? [];
    expect(entry?.note).toEqual(news);
    expect(entry?.config).toEqual({ costs: { days: 14, gold: 0 } });
    expect(entry?.label).toContain("Zara");
  });
});

describe("queueing the Inquisitive Agency's Research", () => {
  it("asks whom to watch, keeps it with the order, for a bastion turn", async () => {
    // Arrange
    FakeDialog.opened = 0;
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      identifier: "inquisitive-agency",
    });
    facility.system.activities = new Map([
      ["research00000000", activity("research00000000", "research")],
    ]);
    await ensureStorage(world, character);
    const watch = { kind: "watch", person: "Baron Ilyan" } as const;
    const askNote = vi.fn(() => Promise.resolve(watch));
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      outcomeAsk: () =>
        Promise.resolve({
          askNote,
          askDrinker: vi.fn(),
          askTrainees: vi.fn(),
          askGift: vi.fn(),
          askTheater: vi.fn(),
          askGarden: vi.fn(),
          askConstruct: vi.fn(),
        }),
    };
    const room = facility as unknown as FacilityItem;

    // Act
    const outcome = await queueOrder(character, room, "research00000000", deps);

    // Assert
    expect(outcome).toBe("queued");
    expect(FakeDialog.opened).toBe(0);
    expect(askNote).toHaveBeenCalledWith(
      { room: facility.name, kinds: ["watch"] },
      world.port,
    );
    const [entry] = readPlan(character).plan[room.id]?.queue ?? [];
    expect(entry?.note).toEqual(watch);
    expect(entry?.config).toEqual({ costs: { days: 7, gold: 0 } });
    expect(entry?.label).toContain("Baron Ilyan");
  });
});

describe("queueing a Garden's Change (M6 part 4)", () => {
  async function garden(pick: object | null) {
    FakeDialog.next = { costs: { days: 21, gold: 0 } };
    FakeDialog.opened = 0;
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "garden");
    facility.system.activities = new Map([
      ["change0000000000", activity("change0000000000", "change")],
    ]);
    await ensureStorage(world, character);
    const askGarden = vi.fn((): Promise<GardenChange | null> =>
      Promise.resolve(pick as GardenChange | null),
    );
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      outcomeAsk: () =>
        Promise.resolve({
          askNote: vi.fn(),
          askDrinker: vi.fn(),
          askTrainees: vi.fn(),
          askGift: vi.fn(),
          askTheater: vi.fn(),
          askGarden,
          askConstruct: vi.fn(),
        }),
    };
    return { character, room: facility as unknown as FacilityItem, deps };
  }

  it("asks the new type instead of dnd5e's dialog and keeps it", async () => {
    const ctx = await garden({ slot: 0, type: "poison" });
    const outcome = await queueOrder(
      ctx.character,
      ctx.room,
      "change0000000000",
      ctx.deps,
    );
    expect(outcome).toBe("queued");
    expect(FakeDialog.opened).toBe(0);
    const [entry] = readPlan(ctx.character).plan[ctx.room.id]?.queue ?? [];
    expect(entry?.garden).toEqual({ slot: 0, type: "poison" });
    expect(entry?.config).toEqual({ costs: { days: 21, gold: 0 } });
  });

  it("queues nothing when the question is closed", async () => {
    const ctx = await garden(null);
    expect(
      await queueOrder(ctx.character, ctx.room, "change0000000000", ctx.deps),
    ).toBe("cancelled");
  });
});

describe("queueing a Menagerie's or War Room's recruit (M4's leftovers)", () => {
  const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";
  const bear = {
    kind: "creature",
    sourceUuid: BEAR,
    name: "Brown Bear",
    size: "lg",
    cr: 1,
  };

  async function recruitRoom(
    subtype: string,
    answers: { action: string; count: number }[] = [],
    withDialogs = true,
  ) {
    FakeDialog.opened = 0;
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, subtype, {
      defenders: { value: [], max: 16 },
      hirelings: { value: ["Actor.l1", "Actor.l2"], max: 10 },
    });
    facility.system.activities = new Map([
      ["recruit000000000", activity("recruit000000000", "recruit")],
    ]);
    await ensureStorage(world, character);
    world.documents.set(BEAR, {
      name: "Brown Bear",
      type: "npc",
      system: { traits: { size: "lg" }, details: { cr: 1 } },
    });
    const asked = [...answers];
    const dialogs = {
      browseActor: vi.fn(() => Promise.resolve(BEAR)),
      confirm: vi.fn(() => Promise.resolve(true)),
      ask: vi.fn(() => Promise.resolve(asked.shift() ?? null)),
    };
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      ...(withDialogs ? { recruitDialogs: dialogs } : {}),
    };
    const room = facility as unknown as FacilityItem;
    const queue = () => queueOrder(character, room, "recruit000000000", deps);
    const queued = () => readPlan(character).plan[room.id]?.queue ?? [];
    return { world, dialogs, queue, queued };
  }

  it("asks the creature through the picker and keeps it, at its price", async () => {
    // Arrange
    const ctx = await recruitRoom("menagerie");

    // Act
    const outcome = await ctx.queue();

    // Assert
    expect(outcome).toBe("queued");
    expect(FakeDialog.opened).toBe(0);
    const [entry] = ctx.queued();
    expect(entry?.recruit).toEqual(bear);
    expect(entry?.config).toEqual({ costs: { days: 7, gold: 1000 } });
    expect(entry?.label).toBe("DND5E.FACILITY.Orders.recruit.inf: Brown Bear");
  });

  it("counts the creatures already queued for the space left", async () => {
    // Arrange: four bears fill the Menagerie
    const ctx = await recruitRoom("menagerie");
    for (let i = 0; i < 4; i++) await ctx.queue();

    // Act
    const fifth = await ctx.queue();

    // Assert
    expect(fifth).toBe("cancelled");
    expect(ctx.queued()).toHaveLength(4);
    expect(ctx.dialogs.browseActor).toHaveBeenCalledTimes(4);
  });

  it("queues a lieutenant, then soldiers the new lieutenant helps muster", async () => {
    // Arrange
    const ctx = await recruitRoom("warRoom", [
      { action: "lieutenant", count: 0 },
      { action: "mounted", count: 60 },
    ]);

    // Act
    await ctx.queue();
    await ctx.queue();

    // Assert
    expect(ctx.queued().map((o) => [o.recruit, o.label, o.config])).toEqual([
      [
        { kind: "lieutenant" },
        "DND5E.FACILITY.Orders.recruit.inf: immersive-bastions.plan.recruit.lieutenant",
        { costs: { days: 7, gold: 0 } },
      ],
      [
        { kind: "soldiers", count: 60, mounted: true },
        'DND5E.FACILITY.Orders.recruit.inf: immersive-bastions.plan.recruit.mounted {"count":"60"}',
        { costs: { days: 7, gold: 0 } },
      ],
    ]);
  });

  it("opens one picker for a double click on Queue", async () => {
    // Arrange: the browser stays open until the test answers it
    const ctx = await recruitRoom("menagerie");
    let answer: (uuid: string) => void = () => undefined;
    ctx.dialogs.browseActor.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          answer = resolve;
        }),
    );

    // Act
    const first = ctx.queue();
    const second = await ctx.queue();
    answer(BEAR);

    // Assert
    expect(second).toBe("cancelled");
    expect(await first).toBe("queued");
    expect(ctx.dialogs.browseActor).toHaveBeenCalledTimes(1);
    expect(ctx.queued()).toHaveLength(1);
  });

  it("queues nothing when the dialog is closed", async () => {
    const ctx = await recruitRoom("warRoom", []);

    expect(await ctx.queue()).toBe("cancelled");
    expect(ctx.queued()).toEqual([]);
  });

  it("refuses without the pickers' dialogs rather than queue no choice", async () => {
    const ctx = await recruitRoom("menagerie", [], false);

    expect(await ctx.queue()).toBe("not-an-order");
    expect(FakeDialog.opened).toBe(0);
  });
});

describe("queueing a creature room's recruit at its own price", () => {
  const SWORD = "Compendium.dnd5e.actors24.Actor.mmAnimatedFlying";
  const DRYAD = "Compendium.dnd5e.actors24.Actor.dryad";

  async function room(system: object, picked: string | null) {
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      defenders: { value: [], max: 16 },
      ...system,
    });
    facility.system.activities = new Map([
      ["recruit000000000", activity("recruit000000000", "recruit")],
    ]);
    await ensureStorage(world, character);
    world.documents.set(SWORD, {
      name: "Animated Flying Sword",
      type: "npc",
      system: { traits: { size: "sm" }, details: { cr: 0.25 } },
    });
    world.documents.set(DRYAD, {
      name: "Dryad",
      type: "npc",
      system: {
        traits: { size: "med" },
        details: { cr: 1, type: { value: "fey" } },
      },
    });
    const askConstruct = vi.fn(() => Promise.resolve(picked));
    const deps: QueueDeps = {
      port: world.port,
      serial: createSerializer(),
      canManage: () => true,
      settings: () => DEFAULT_SETTINGS,
      categoryOf: () => undefined,
      outcomeAsk: () =>
        Promise.resolve({
          askNote: vi.fn(),
          askDrinker: vi.fn(),
          askTrainees: vi.fn(),
          askGift: vi.fn(),
          askTheater: vi.fn(),
          askGarden: vi.fn(),
          askConstruct,
        }),
      recruitDialogs: {
        browseActor: vi.fn(() => Promise.resolve(DRYAD)),
        confirm: vi.fn(() => Promise.resolve(true)),
      },
    };
    const forge = facility as unknown as FacilityItem;
    const queue = () => queueOrder(character, forge, "recruit000000000", deps);
    const queued = () => readPlan(character).plan[forge.id]?.queue ?? [];
    return { deps, askConstruct, queue, queued };
  }

  it("asks the Construct Forge's construct in its list, at the list's days and cost", async () => {
    // Arrange
    const ctx = await room(
      { identifier: "construct-forge" },
      "mmAnimatedFlying",
    );

    // Act
    const outcome = await ctx.queue();

    // Assert
    expect(outcome).toBe("queued");
    expect(ctx.deps.recruitDialogs?.browseActor).not.toHaveBeenCalled();
    const [entry] = ctx.queued();
    expect(entry?.recruit).toEqual({
      kind: "creature",
      sourceUuid: SWORD,
      name: "Animated Flying Sword",
      size: "sm",
      cr: 0.25,
    });
    expect(entry?.config).toEqual({ costs: { days: 7, gold: 250 } });
    expect(entry?.label).toBe(
      "DND5E.FACILITY.Orders.recruit.inf: Animated Flying Sword",
    );
  });

  it("queues nothing when the list is closed", async () => {
    const ctx = await room({ identifier: "construct-forge" }, null);

    expect(await ctx.queue()).toBe("cancelled");
    expect(ctx.queued()).toEqual([]);
  });

  it("queues the Grove's creature for free, not at a Menagerie's price", async () => {
    // Arrange
    const ctx = await room(
      {
        identifier: "emerald-enclave-grove",
        type: { value: "special", subtype: "menagerie" },
      },
      null,
    );

    // Act
    const outcome = await ctx.queue();

    // Assert
    expect(outcome).toBe("queued");
    expect(ctx.queued()[0]?.config).toEqual({ costs: { days: 7, gold: 0 } });
  });
});
