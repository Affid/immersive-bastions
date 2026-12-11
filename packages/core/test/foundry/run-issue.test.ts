import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import type { StopChoice } from "../../src/domain/run.ts";
import type { QueuedOrder } from "../../src/domain/week-plan.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { takePass } from "../../src/foundry/recruit-issue.ts";
import { setLocked } from "../../src/foundry/room-store.ts";
import {
  issueOwner,
  roomIsFree,
  type IssueDeps,
  type StopInfo,
} from "../../src/foundry/run-issue.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { readPlan } from "../../src/foundry/week-plan-store.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
  type FakeItem,
} from "../fakes.ts";

const M = "immersive-bastions";

const order = (id: string, gold = 10): QueuedOrder => ({
  id,
  activityId: "craftOrder000000",
  order: "craft",
  config: { costs: { days: 7, gold }, craft: { item: "Item.sword" } },
  label: `Craft ${id}`,
});

/** dnd5e's order activity: `use` sets the room's progress, or refuses. */
function orderActivity(facility: FakeItem, refuse: () => boolean) {
  return {
    id: "craftOrder000000",
    type: "order",
    order: "craft",
    uses: [] as object[],
    use(usage: { costs: { days: number } }) {
      this.uses.push(usage);
      if (refuse()) return Promise.resolve(undefined);
      return facility
        .update({
          system: {
            progress: { value: 0, max: usage.costs.days, order: "craft" },
          },
        })
        .then(() => ({ ok: true }));
    },
  };
}

async function setup(
  options: {
    gp?: number;
    answers?: StopChoice[];
    refuse?: () => boolean;
    settings?: Partial<ModuleSettings>;
  } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  await character.update({ "system.currency.gp": options.gp ?? 100 });
  const bastion = await ensureStorage(world, character);
  const activity = orderActivity(facility, options.refuse ?? (() => false));
  facility.system.activities = new Map([[activity.id, activity]]);
  const answers = [...(options.answers ?? [])];
  const asked: StopInfo[] = [];
  const deps: IssueDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...options.settings }),
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => true,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
    ask: (stop) => {
      asked.push(stop);
      return Promise.resolve(answers.shift() ?? "stop");
    },
    settled: vi.fn(() => Promise.resolve()),
  };
  const queue = async (
    queued: QueuedOrder[],
    repeat: QueuedOrder | null = null,
  ) =>
    character.setFlag(M, `weekPlan.${facility.id}`, {
      queue: queued,
      repeat: repeat ? [repeat] : [],
    });
  const owner = { character, availability: "present" as const };
  const plan = () => readPlan(character).plan[facility.id];
  return {
    world,
    character,
    facility,
    bastion,
    activity,
    deps,
    asked,
    queue,
    owner,
    plan,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

describe("roomIsFree", () => {
  it("is free without an order or anything holding it", async () => {
    const { world, facility } = await setup();

    expect(roomIsFree(facility as unknown as FacilityItem, world.port)).toBe(
      true,
    );
  });

  it.each([
    [
      "running an order",
      ({ facility }: Setup) =>
        facility.update({
          system: { progress: { value: 1, max: 7, order: "craft" } },
        }),
    ],
    [
      "shut down",
      ({ facility }: Setup) => facility.update({ system: { disabled: true } }),
    ],
    [
      "waiting for payment",
      ({ facility, bastion }: Setup) =>
        bastion.setFlag(
          M,
          "ledger.e",
          createEntry({
            id: "e",
            facilityId: facility.id,
            source: "order",
            order: "craft",
            amountGp: 10,
            status: "awaiting",
            createdAt: 0,
          }),
        ),
    ],
    [
      "holding unpaid results",
      ({ facility, bastion }: Setup) =>
        setLocked(bastion, facility.id, {
          ledgerId: "e",
          completedAt: 1,
          items: [],
        }),
    ],
  ])("isn't free while %s", async (_name, arrange) => {
    const ctx = await setup();
    await arrange(ctx);

    expect(
      roomIsFree(ctx.facility as unknown as FacilityItem, ctx.world.port),
    ).toBe(false);
  });
});

describe("issueOwner", () => {
  it("replays the next queued order without its dialog, and uses it up", async () => {
    // Arrange
    const { owner, deps, queue, activity, facility, plan } = await setup();
    await queue([order("a"), order("b")]);

    // Act
    const result = await issueOwner(owner, 1, deps);

    // Assert
    expect(result).toEqual({
      issued: [`${M}.run.issued {"room":"Smithy","label":"Craft a"}`],
      notes: [],
      stop: false,
    });
    expect(activity.uses).toEqual([
      {
        costs: { days: 7, gold: 10 },
        craft: { item: "Item.sword" },
        consume: false,
      },
    ]);
    expect(deps.settled).toHaveBeenCalledWith(facility.uuid);
    expect(plan()?.queue.map((o) => o.id)).toEqual(["b"]);
  });

  it("keeps the repeating order for next week", async () => {
    const { owner, deps, queue, plan } = await setup();
    await queue([], order("r"));

    await issueOwner(owner, 1, deps);

    expect(plan()?.repeat?.id).toBe("r");
  });

  it("leaves a busy room alone", async () => {
    // Arrange
    const { owner, deps, queue, facility, activity } = await setup();
    await queue([order("a")]);
    await facility.update({
      system: { progress: { value: 2, max: 7, order: "craft" } },
    });

    // Act
    const result = await issueOwner(owner, 1, deps);

    // Assert
    expect(result.issued).toEqual([]);
    expect(activity.uses).toEqual([]);
  });

  it("stops to ask about an order nobody can pay for", async () => {
    // Arrange
    const { owner, deps, queue, asked, activity } = await setup({
      gp: 5,
      answers: ["stop"],
    });
    await queue([order("a", 50)]);

    // Act
    const result = await issueOwner(owner, 3, deps);

    // Assert
    expect(result.stop).toBe(true);
    expect(asked).toEqual([
      {
        reason: "unaffordable",
        week: 3,
        character: "Hero",
        room: "Smithy",
        label: "Craft a",
        costGp: 50,
        choices: ["retry", "await", "skip", "remove", "stop"],
      },
    ]);
    expect(activity.uses).toEqual([]);
  });

  it("issues it waiting for payment when the GM says so", async () => {
    const { owner, deps, queue, activity } = await setup({
      gp: 5,
      answers: ["await"],
    });
    await queue([order("a", 50)]);

    const result = await issueOwner(owner, 1, deps);

    expect(result.issued).toHaveLength(1);
    expect(activity.uses).toHaveLength(1);
  });

  it("tries again after a deposit", async () => {
    // Arrange: the GM adds coins, then retries
    const ctx = await setup({ gp: 5 });
    await ctx.queue([order("a", 50)]);
    ctx.deps = {
      ...ctx.deps,
      ask: async () => {
        await ctx.character.update({ "system.currency.gp": 100 });
        return "retry";
      },
    };

    // Act
    const result = await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(result.issued).toHaveLength(1);
  });

  it("skips the order this week, keeping it in the plan", async () => {
    const { owner, deps, queue, plan } = await setup({
      gp: 5,
      answers: ["skip"],
    });
    await queue([order("a", 50)]);

    const result = await issueOwner(owner, 1, deps);

    expect(result).toMatchObject({ issued: [], stop: false });
    expect(result.notes).toHaveLength(1);
    expect(plan()?.queue.map((o) => o.id)).toEqual(["a"]);
  });

  it("removes the order from the plan and goes on to the next", async () => {
    // Arrange
    const { owner, deps, queue, plan } = await setup({
      gp: 20,
      answers: ["remove"],
    });
    await queue([order("a", 50), order("b", 10)]);

    // Act
    const result = await issueOwner(owner, 1, deps);

    // Assert
    expect(result.issued).toHaveLength(1);
    expect(result.notes).toHaveLength(1);
    expect(plan()).toBeUndefined();
  });

  it("asks about an order dnd5e or the limits refused, offering no waiting", async () => {
    const { owner, deps, queue, asked } = await setup({
      refuse: () => true,
      answers: ["skip"],
    });
    await queue([order("a")]);

    await issueOwner(owner, 1, deps);

    expect(asked[0]).toMatchObject({
      reason: "refused",
      choices: ["retry", "skip", "remove", "stop"],
    });
  });

  it("asks about an Enlarge planned before the room grew Vast, which dnd5e refuses", async () => {
    // Arrange: dnd5e's Enlarge refuses a Vast room, with its own notice
    const { owner, deps, queue, asked, facility, plan } = await setup({
      answers: ["skip"],
    });
    await facility.update({ "system.size": "vast" });
    const uses: object[] = [];
    const enlarge = {
      id: "enlargeOrder0000",
      type: "order",
      order: "enlarge",
      use: (usage: object) => {
        uses.push(usage);
        const vast = facility.system.size === "vast";
        return Promise.resolve(vast ? undefined : { ok: true });
      },
    };
    facility.system.activities = new Map([[enlarge.id, enlarge]]);
    await queue([
      {
        id: "e",
        activityId: enlarge.id,
        order: "enlarge",
        config: { costs: { days: 0, gold: 0 } },
        label: "Enlarge",
      },
    ]);

    // Act
    const result = await issueOwner(owner, 2, deps);

    // Assert: tried once, asked about, kept in the plan
    expect(uses).toHaveLength(1);
    expect(asked[0]).toMatchObject({ reason: "refused", week: 2 });
    expect(result.issued).toEqual([]);
    expect(plan()?.queue).toHaveLength(1);
  });

  it("asks about every cost when the GM decides each one, saying so", async () => {
    // Arrange: plenty of coins, but the GM decides
    const { owner, deps, queue, asked } = await setup({
      gp: 500,
      answers: ["skip"],
      settings: { paymentTiming: "gm" },
    });
    await queue([order("a", 50)]);

    // Act
    await issueOwner(owner, 1, deps);

    // Assert
    expect(asked[0]).toMatchObject({
      reason: "approval",
      choices: ["retry", "await", "skip", "remove", "stop"],
    });
  });

  it("refuses an entry whose order isn't the room's", async () => {
    // Arrange: a forged or stale entry for another order
    const { owner, deps, queue, asked, activity } = await setup({
      answers: ["skip"],
    });
    await queue([{ ...order("a"), order: "harvest" }]);

    // Act
    await issueOwner(owner, 1, deps);

    // Assert
    expect(asked[0]?.reason).toBe("refused");
    expect(activity.uses).toEqual([]);
  });

  it("doesn't stop for a cost paid on completion", async () => {
    const { owner, deps, queue, asked } = await setup({
      gp: 0,
      settings: { paymentTiming: "completion" },
    });
    await queue([order("a", 50)]);

    const result = await issueOwner(owner, 1, deps);

    expect(asked).toEqual([]);
    expect(result.issued).toHaveLength(1);
  });

  it("pays from the purse only while the owner is away but in touch", async () => {
    // Arrange: coins on the owner, an empty purse
    const { owner, deps, queue, asked, bastion } = await setup({ gp: 100 });
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });
    await queue([order("a", 50)]);

    // Act
    await issueOwner({ ...owner, availability: "in-touch" }, 1, deps);

    // Assert
    expect(asked[0]?.reason).toBe("unaffordable");
  });

  it("issues nothing for an owner who can't give orders", async () => {
    const { owner, deps, queue, activity } = await setup();
    await queue([order("a")]);

    const result = await issueOwner(
      { ...owner, availability: "away" },
      1,
      deps,
    );

    expect(result).toEqual({ issued: [], notes: [], stop: false });
    expect(activity.uses).toEqual([]);
  });
});

describe("replaying research at a lore room", () => {
  const research = (id: string, note?: QueuedOrder["note"]): QueuedOrder => ({
    id,
    activityId: "craftOrder000000",
    order: "research",
    config: { costs: { days: 7, gold: 0 } },
    label: `Research ${id}`,
    ...(note ? { note } : {}),
  });

  async function library() {
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "library" },
    });
    Object.assign(ctx.activity, { order: "research" });
    const seen: unknown[] = [];
    const use = ctx.activity.use.bind(ctx.activity);
    ctx.activity.use = (usage) => {
      seen.push(ctx.facility.getFlag(M, "researchNote"));
      return use(usage);
    };
    return { ...ctx, seen };
  }

  it("saves the queued note on the room before issuing it", async () => {
    // Arrange
    const ctx = await library();
    await ctx.queue([research("a", { kind: "lore", topic: "Vecna" })]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(ctx.seen).toEqual([{ kind: "lore", topic: "Vecna" }]);
  });

  it("clears an old note for research queued without one", async () => {
    // Arrange
    const ctx = await library();
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "Old",
    });
    await ctx.queue([research("a")]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(ctx.seen).toEqual([undefined]);
  });
});

describe("replaying the Noble Residence's Recruit", () => {
  it("saves the queued news on the room before issuing it", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "" },
      "system.identifier": "lords-alliance-noble-residence",
    });
    Object.assign(ctx.activity, { order: "recruit" });
    const seen: unknown[] = [];
    const use = ctx.activity.use.bind(ctx.activity);
    ctx.activity.use = (usage) => {
      seen.push(ctx.facility.getFlag(M, "researchNote"));
      return use(usage);
    };
    const news = { kind: "news", who: "Zara", place: "Waterdeep" } as const;
    await ctx.queue([
      {
        id: "a",
        activityId: "craftOrder000000",
        order: "recruit",
        config: { costs: { days: 14, gold: 0 } },
        label: "Recruit: Zara",
        note: news,
      },
    ]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(seen).toEqual([news]);
  });
});

describe("replaying a Garden's Change (M6 part 4)", () => {
  it("sets the queued type once the order is issued", async () => {
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "garden" },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    Object.assign(ctx.activity, { order: "change" });
    await ctx.queue([
      {
        id: "a",
        activityId: "craftOrder000000",
        order: "change",
        config: { costs: { days: 21, gold: 0 } },
        label: "Change a",
        garden: { slot: 0, type: "herb" },
      },
    ]);
    await issueOwner(ctx.owner, 1, ctx.deps);
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
  });

  it("keeps the types before a replayed Change on the facility, for a cancel", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.facility.update({
      "system.type": { value: "special", subtype: "garden" },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    Object.assign(ctx.activity, { order: "change" });
    await ctx.queue([
      {
        id: "a",
        activityId: "craftOrder000000",
        order: "change",
        config: { costs: { days: 21, gold: 0 } },
        label: "Change a",
        garden: { slot: 0, type: "herb" },
      },
    ]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    expect(ctx.facility.getFlag(M, "gardenBefore")).toEqual(["food"]);
    expect(ctx.facility.getFlag(M, "gardenChange")).toBeUndefined();
  });
});

describe("replaying a Menagerie's or War Room's recruit (M4's leftovers)", () => {
  const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";
  const bear = {
    kind: "creature" as const,
    sourceUuid: BEAR,
    name: "Brown Bear",
    size: "lg",
    cr: 1,
  };
  const recruit = (choice?: QueuedOrder["recruit"]): QueuedOrder => ({
    id: "a",
    activityId: "craftOrder000000",
    order: "recruit",
    config: { costs: { days: 7, gold: choice ? 1000 : 0 } },
    label: "Recruit a",
    ...(choice ? { recruit: choice } : {}),
  });

  async function room(
    subtype: string,
    staff: { defenders?: string[]; hirelings?: string[] } = {},
  ) {
    const ctx = await setup({ gp: 5000 });
    await ctx.facility.update({
      "system.type": { value: "special", subtype },
      "system.defenders": { value: staff.defenders ?? [], max: 16 },
      "system.hirelings": {
        value: staff.hirelings ?? ["Actor.l1", "Actor.l2"],
        max: 10,
      },
    });
    ctx.world.documents.set(
      BEAR,
      new FakeActor({
        name: "Brown Bear",
        type: "npc",
        system: { traits: { size: "lg" }, details: { cr: 1 } },
      }),
    );
    Object.assign(ctx.activity, { order: "recruit" });
    const seen: { flag: unknown; pass: boolean }[] = [];
    const use = ctx.activity.use.bind(ctx.activity);
    ctx.activity.use = (usage) => {
      const facility = ctx.facility as unknown as FacilityItem;
      seen.push({
        flag: ctx.facility.getFlag(M, "recruit"),
        pass: takePass(facility),
      });
      return use(usage);
    };
    return { ...ctx, seen };
  }

  it("saves the queued creature on the room and lets it past the picker once", async () => {
    // Arrange
    const ctx = await room("menagerie");
    await ctx.queue([recruit(bear)]);

    // Act
    const result = await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(result.issued).toHaveLength(1);
    expect(ctx.seen).toEqual([{ flag: bear, pass: true }]);
    expect(ctx.asked).toEqual([]);
  });

  it("issues a queued lieutenant or soldiers the lieutenants can muster", async () => {
    const ctx = await room("warRoom");
    const soldiers = { kind: "soldiers" as const, count: 200, mounted: false };
    await ctx.queue([recruit(soldiers)]);

    await issueOwner(ctx.owner, 1, ctx.deps);

    expect(ctx.seen).toEqual([{ flag: soldiers, pass: true }]);
  });

  it("stops and says why when the creature no longer fits", async () => {
    // Arrange: four bears fill the Menagerie
    const ctx = await room("menagerie", {
      defenders: Array.from({ length: 4 }, () => BEAR),
    });
    await ctx.queue([recruit(bear)]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(ctx.seen).toEqual([]);
    expect(ctx.asked.map((a) => a.reason)).toEqual(["refused"]);
    expect(ctx.world.notices.at(-1)).toEqual({
      level: "warn",
      message: `${M}.menagerie.refusal.space`,
    });
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("stops for a creature gone from its compendium", async () => {
    const ctx = await room("menagerie");
    ctx.world.documents.delete(BEAR);
    await ctx.queue([recruit(bear)]);

    await issueOwner(ctx.owner, 1, ctx.deps);

    expect(ctx.seen).toEqual([]);
    expect(ctx.world.notices.at(-1)?.message).toContain(
      `${M}.plan.recruit.gone`,
    );
  });

  it("stops for a source that isn't a creature", async () => {
    const ctx = await room("menagerie");
    ctx.world.documents.set(
      BEAR,
      new FakeActor({
        name: "Brown Bear",
        type: "character",
        system: { traits: { size: "lg" }, details: { cr: 1 } },
      }),
    );
    await ctx.queue([recruit(bear)]);

    await issueOwner(ctx.owner, 1, ctx.deps);

    expect(ctx.seen).toEqual([]);
    expect(ctx.world.notices.at(-1)?.message).toContain(
      `${M}.plan.recruit.gone`,
    );
  });

  it("stops for more soldiers than the lieutenants muster now", async () => {
    const ctx = await room("warRoom", { hirelings: ["Actor.l1"] });
    await ctx.queue([
      recruit({ kind: "soldiers", count: 200, mounted: false }),
    ]);

    await issueOwner(ctx.owner, 1, ctx.deps);

    expect(ctx.seen).toEqual([]);
    expect(ctx.world.notices.at(-1)?.message).toContain(
      `${M}.warRoom.refusal.count`,
    );
  });

  it("stops for a recruit queued with nothing chosen, or the wrong kind", async () => {
    // Arrange
    const empty = await room("menagerie");
    await empty.queue([recruit()]);
    const wrong = await room("warRoom");
    await wrong.queue([recruit(bear)]);

    // Act
    await issueOwner(empty.owner, 1, empty.deps);
    await issueOwner(wrong.owner, 1, wrong.deps);

    // Assert
    for (const ctx of [empty, wrong]) {
      expect(ctx.seen).toEqual([]);
      expect(ctx.world.notices.at(-1)?.message).toContain(
        `${M}.plan.recruit.noChoice`,
      );
    }
  });

  it("clears the saved choice when the order fails, and lets the failure through", async () => {
    // Arrange
    const ctx = await room("warRoom");
    Object.assign(ctx.activity, {
      use: () => Promise.reject(new Error("dnd5e failed")),
    });
    await ctx.queue([recruit({ kind: "lieutenant" })]);

    // Act and assert
    await expect(issueOwner(ctx.owner, 1, ctx.deps)).rejects.toThrow(
      "dnd5e failed",
    );
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("clears the saved choice and the pass when dnd5e refuses the order", async () => {
    // Arrange
    const ctx = await room("warRoom");
    ctx.activity.use = () => Promise.resolve(undefined);
    await ctx.queue([recruit({ kind: "lieutenant" })]);

    // Act
    await issueOwner(ctx.owner, 1, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
    expect(takePass(ctx.facility as unknown as FacilityItem)).toBe(false);
  });
});
