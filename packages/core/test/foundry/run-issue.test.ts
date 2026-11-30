import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import type { StopChoice } from "../../src/domain/run.ts";
import type { QueuedOrder } from "../../src/domain/week-plan.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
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
});
