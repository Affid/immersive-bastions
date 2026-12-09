import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NOTHING_AHEAD,
  recruitsAhead,
} from "../../src/domain/recruit-ahead.ts";
import {
  chooseRecruit,
  CREATURE_FILTERS,
  installRecruitPicker,
  type PickDeps,
} from "../../src/foundry/recruit-pick.ts";
import {
  characterWithFacility,
  FakeActor,
  fakeWorld,
  type FakeItem,
  type FakeWorld,
  stubNumberFormat,
} from "../fakes.ts";

const M = "immersive-bastions";
const BEAR = "Compendium.dnd5e.actors24.Actor.mmBrownBear00000";

type Listener = (...args: unknown[]) => unknown;

interface Ctx {
  world: FakeWorld;
  facility: FakeItem;
  activity: { id: string; type: string; order: string; item: FakeItem };
  use: ReturnType<typeof vi.fn>;
  deps: PickDeps;
  fire: () => unknown;
  passedThrough: unknown[];
}

function setup(
  options: {
    subtype?: string;
    pick?: string | null;
    confirm?: boolean;
    defenders?: string[];
    order?: string;
    useCallsHook?: boolean;
    /** How many times dnd5e's use reaches the hook (a second, stray use). */
    hookCalls?: number;
    /** What dnd5e's use returns: null when another hook refused it. */
    used?: object | null;
    noActivity?: boolean;
    asked?: { action: string; count: number } | null;
    hirelings?: string[];
    army?: object;
  } = {},
): Ctx {
  const world = fakeWorld();
  const { facility } = characterWithFacility(
    world,
    options.subtype ?? "menagerie",
    {
      defenders: { value: options.defenders ?? [], max: 16 },
      hirelings: {
        value: options.hirelings ?? ["Actor.l1", "Actor.l2"],
        max: 10,
      },
    },
  );
  if (options.army) void facility.setFlag(M, "army", options.army);
  world.documents.set(
    BEAR,
    new FakeActor({
      name: "Brown Bear",
      type: "npc",
      system: { traits: { size: "lg" }, details: { cr: 1 } },
    }),
  );
  const listeners: Listener[] = [];
  const activity = {
    id: "act1",
    type: "order",
    order: options.order ?? "recruit",
    item: facility,
  };
  const passedThrough: unknown[] = [];
  const fire = () =>
    listeners.map((fn) => fn(activity)).find((r) => r === false);
  const use = vi.fn(() => {
    if (options.useCallsHook !== false)
      for (let i = 0; i < (options.hookCalls ?? 1); i++)
        passedThrough.push(listeners.map((fn) => fn(activity))[0]);
    return Promise.resolve(options.used === undefined ? {} : options.used);
  });
  facility.system.activities = {
    get: () => (options.noActivity ? undefined : { ...activity, use }),
  };
  const deps: PickDeps = {
    port: world.port,
    onError: vi.fn(),
    browseActor: vi.fn(() =>
      Promise.resolve(options.pick === undefined ? BEAR : options.pick),
    ),
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
    ask: vi.fn(() =>
      Promise.resolve(
        options.asked === undefined
          ? { action: "lieutenant", count: 0 }
          : options.asked,
      ),
    ),
  };
  installRecruitPicker(
    {
      on: (_hook, fn) => {
        listeners.push(fn as Listener);
        return 1;
      },
    },
    deps,
  );
  return { world, facility, activity, use, deps, fire, passedThrough };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the Menagerie's recruit picker", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("picks a creature in dnd5e's browser, then issues the order at its price", async () => {
    // Arrange
    stubNumberFormat();
    const ctx = setup();

    // Act
    const result = ctx.fire();
    await flush();

    // Assert: dnd5e's own use was stopped, then replayed at the price
    expect(result).toBe(false);
    expect(ctx.deps.browseActor).toHaveBeenCalledWith(CREATURE_FILTERS);
    expect(vi.mocked(ctx.deps.confirm).mock.calls[0]?.[1]).toContain(
      '"gold":"1,000"',
    );
    expect(ctx.facility.getFlag(M, "recruit")).toEqual({
      kind: "creature",
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 1000 } },
      { configure: false },
      {},
    );
    expect(ctx.passedThrough).toEqual([undefined]);
  });

  it("locks the browser to creatures the Menagerie can take", () => {
    expect(CREATURE_FILTERS).toEqual({
      filters: {
        locked: {
          documentClass: "Actor",
          types: new Set(["npc"]),
          additional: {
            cr: { min: 0, max: 3 },
            size: { tiny: 1, sm: 1, med: 1, lg: 1 },
          },
        },
      },
    });
  });

  it("does nothing more when the browser or the confirmation is cancelled", async () => {
    const closed = setup({ pick: null });
    const declined = setup({ confirm: false });

    closed.fire();
    declined.fire();
    await flush();

    expect(closed.deps.confirm).not.toHaveBeenCalled();
    expect(declined.use).not.toHaveBeenCalled();
    expect(declined.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("refuses a creature too strong or too big, and a full Menagerie", async () => {
    // Arrange
    const strong = setup({ pick: "Compendium.x.y.Actor.king" });
    strong.world.documents.set(
      "Compendium.x.y.Actor.king",
      new FakeActor({
        name: "King",
        type: "npc",
        system: { traits: { size: "lg" }, details: { cr: 9 } },
      }),
    );
    const full = setup({ defenders: ["a", "b", "c", "d"] });

    // Act
    strong.fire();
    full.fire();
    await flush();

    // Assert
    expect(strong.use).not.toHaveBeenCalled();
    expect(strong.world.notices.at(-1)?.level).toBe("warn");
    expect(full.deps.browseActor).not.toHaveBeenCalled();
    expect(full.world.notices.at(-1)?.level).toBe("warn");
  });

  it("leaves other rooms and other orders to dnd5e", async () => {
    const smithy = setup({ subtype: "smithy" });
    const trade = setup({ order: "trade" });

    expect(smithy.fire()).toBeUndefined();
    expect(trade.fire()).toBeUndefined();
    await flush();
    expect(smithy.deps.browseActor).not.toHaveBeenCalled();
  });

  it("forgets the pass when the order was refused before reaching the picker", async () => {
    // Arrange: another hook refuses the replayed order
    const ctx = setup({ useCallsHook: false });
    ctx.fire();
    await flush();

    // Act: the owner tries again
    const again = ctx.fire();
    await flush();

    // Assert: the picker opens again instead of letting it through
    expect(again).toBe(false);
    expect(ctx.deps.browseActor).toHaveBeenCalledTimes(2);
  });
});

describe("the Emerald Enclave Grove's recruit picker (docs/PLAN.md 8.13)", () => {
  const TREANT = "Compendium.dnd5e.actors24.Actor.treant";

  async function grove(pick: string) {
    const ctx = setup({ pick });
    await ctx.facility.update({
      system: { identifier: "emerald-enclave-grove" },
    });
    ctx.world.documents.set(
      TREANT,
      new FakeActor({
        name: "Treant",
        type: "npc",
        system: {
          traits: { size: "huge" },
          details: { cr: 9, type: { value: "plant" } },
        },
      }),
    );
    return ctx;
  }

  it("locks the browser to the Grove's creatures and issues the order free", async () => {
    // Arrange
    const ctx = await grove(TREANT);

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.deps.browseActor).toHaveBeenCalledWith({
      filters: {
        locked: {
          documentClass: "Actor",
          types: new Set(["npc"]),
          additional: {
            cr: { min: 0, max: 9 },
            size: { tiny: 1, sm: 1, med: 1, lg: 1, huge: 1 },
            type: { plant: 1, fey: 1, celestial: 1 },
          },
        },
      },
    });
    const text = vi.mocked(ctx.deps.confirm).mock.calls[0]?.[1];
    expect(text).toContain(`${M}.grove.confirm.text`);
    expect(text).toContain(`${M}.grove.list`);
    expect(ctx.facility.getFlag(M, "recruit")).toMatchObject({
      name: "Treant",
      size: "huge",
      cr: 9,
    });
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 0 } },
      { configure: false },
      {},
    );
  });

  it("refuses a creature that isn't a Plant, Fey or Celestial", async () => {
    // Arrange: the Brown Bear, a Beast
    const ctx = await grove(BEAR);

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
    expect(ctx.world.notices.at(-1)?.message).toBe(`${M}.grove.refusal.type`);
  });
});

describe("the picker's pass and guards", () => {
  it("lets exactly one use through for the chosen recruit", async () => {
    const ctx = setup({ hookCalls: 2 });

    ctx.fire();
    await flush();

    // The second use within the same moment meets the picker again.
    expect(ctx.passedThrough).toEqual([undefined, false]);
  });

  it("opens one picker for a double click", async () => {
    const ctx = setup();

    expect(ctx.fire()).toBe(false);
    expect(ctx.fire()).toBe(false);
    await flush();

    expect(ctx.deps.browseActor).toHaveBeenCalledTimes(1);
  });

  it("clears the choice when the order is refused after all", async () => {
    const ctx = setup({ used: null });

    ctx.fire();
    await flush();

    expect(ctx.use).toHaveBeenCalledTimes(1);
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("clears the choice when the order fails while issued", async () => {
    // Arrange
    const ctx = setup();
    ctx.use.mockRejectedValue(new Error("dnd5e failed"));

    // Act
    ctx.fire();
    await flush();
    await flush();

    // Assert
    expect(ctx.deps.onError).toHaveBeenCalledTimes(1);
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("says so when the room's order can't be found", async () => {
    const ctx = setup({ noActivity: true });

    ctx.fire();
    await flush();

    expect(ctx.world.notices.at(-1)?.level).toBe("warn");
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });
});

describe("the War Room's recruit picker", () => {
  it("issues a lieutenant, free", async () => {
    const ctx = setup({ subtype: "warRoom" });

    expect(ctx.fire()).toBe(false);
    await flush();

    expect(ctx.facility.getFlag(M, "recruit")).toEqual({ kind: "lieutenant" });
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 0 } },
      { configure: false },
      {},
    );
  });

  it("issues soldiers, mounted or on foot, within what the lieutenants muster", async () => {
    // Arrange
    const foot = setup({
      subtype: "warRoom",
      asked: { action: "soldiers", count: 150 },
    });
    const mounted = setup({
      subtype: "warRoom",
      asked: { action: "mounted", count: 40 },
    });
    const greedy = setup({
      subtype: "warRoom",
      asked: { action: "mounted", count: 41 },
    });

    // Act
    for (const ctx of [foot, mounted, greedy]) ctx.fire();
    await flush();

    // Assert
    expect(foot.facility.getFlag(M, "recruit")).toEqual({
      kind: "soldiers",
      count: 150,
      mounted: false,
    });
    expect(mounted.facility.getFlag(M, "recruit")).toEqual({
      kind: "soldiers",
      count: 40,
      mounted: true,
    });
    expect(greedy.use).not.toHaveBeenCalled();
    expect(greedy.world.notices.at(-1)?.level).toBe("warn");
  });

  it("refuses soldiers while an army exists, and offers nothing once all is recruited", async () => {
    // Arrange
    const armed = setup({
      subtype: "warRoom",
      asked: { action: "soldiers", count: 10 },
      army: { actorId: "army0", guards: 5, horses: 0 },
    });
    armed.world.actors.push(
      new FakeActor({
        _id: "army0",
        name: "Army",
        type: "npc",
        flags: {
          [M]: { ownerUuid: armed.facility.parent?.uuid, role: "army" },
        },
      }),
    );
    // Ten lieutenants and an army: nothing left to recruit
    const full = setup({
      subtype: "warRoom",
      hirelings: Array.from({ length: 10 }, (_v, i) => `Actor.l${String(i)}`),
      army: { actorId: "army1", guards: 5, horses: 0 },
    });
    full.world.actors.push(
      new FakeActor({
        _id: "army1",
        name: "Army",
        type: "npc",
        flags: { [M]: { ownerUuid: full.facility.parent?.uuid, role: "army" } },
      }),
    );

    // Act
    armed.fire();
    full.fire();
    await flush();

    // Assert: the army leaves only a lieutenant to offer
    expect(armed.deps.ask).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      [{ action: "lieutenant", label: expect.any(String) as unknown }],
    );
    expect(armed.use).not.toHaveBeenCalled();
    expect(full.deps.ask).not.toHaveBeenCalled();
    expect(full.world.notices.at(-1)?.level).toBe("warn");
  });

  it("does nothing when the dialog is closed", async () => {
    const ctx = setup({ subtype: "warRoom", asked: null });

    ctx.fire();
    await flush();

    expect(ctx.use).not.toHaveBeenCalled();
  });
});

describe("choosing a recruit for the week plan", () => {
  const wolf = {
    kind: "creature" as const,
    sourceUuid: "Compendium.dnd5e.actors24.Actor.wolf",
    name: "Wolf",
    size: "med",
    cr: 0.25,
  };

  it("chooses a creature without issuing, with the space left after those ahead", async () => {
    // Arrange: one Large creature housed, two Large and a wolf ahead
    const ctx = setup({ defenders: [BEAR] });
    const ahead = recruitsAhead([{ ...wolf, size: "lg" }, wolf, wolf]);

    // Act
    const choice = await chooseRecruit(ctx.facility as never, ctx.deps, ahead);

    // Assert: 16 quarters, less the bear housed (4), those ahead (4, 1,
    // 1) and the new bear (4), leave 2
    expect(choice).toEqual({
      kind: "creature",
      sourceUuid: BEAR,
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    });
    const [title, text] = vi.mocked(ctx.deps.confirm).mock.calls[0] ?? [];
    expect(title).toBe(`${M}.plan.recruit.creatureTitle`);
    expect(text).toContain('"small":"2"');
    expect(ctx.use).not.toHaveBeenCalled();
    expect(ctx.facility.getFlag(M, "recruit")).toBeUndefined();
  });

  it("refuses a creature with no space left once those ahead have come", async () => {
    const ctx = setup();
    const ahead = recruitsAhead(Array(4).fill({ ...wolf, size: "lg" }));

    const choice = await chooseRecruit(ctx.facility as never, ctx.deps, ahead);

    expect(choice).toBeNull();
    expect(ctx.deps.browseActor).not.toHaveBeenCalled();
    expect(ctx.world.notices.at(-1)?.level).toBe("warn");
  });

  it("offers soldiers up to what the lieutenants ahead will muster", async () => {
    // Arrange: two lieutenants now, one more ahead
    const ctx = setup({
      subtype: "warRoom",
      asked: { action: "soldiers", count: 300 },
    });
    const ahead = recruitsAhead([{ kind: "lieutenant" }]);

    // Act
    const choice = await chooseRecruit(ctx.facility as never, ctx.deps, ahead);

    // Assert
    expect(choice).toEqual({ kind: "soldiers", count: 300, mounted: false });
    expect(ctx.deps.ask).toHaveBeenCalledWith(
      `${M}.plan.recruit.troopTitle`,
      expect.stringContaining('max="300"'),
      expect.any(Array),
    );
    expect(ctx.use).not.toHaveBeenCalled();
  });

  it("offers no soldiers when soldiers are already ahead", async () => {
    const ctx = setup({ subtype: "warRoom" });
    const ahead = recruitsAhead([
      { kind: "soldiers", count: 100, mounted: false },
    ]);

    await chooseRecruit(ctx.facility as never, ctx.deps, ahead);

    expect(ctx.deps.ask).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      [{ action: "lieutenant", label: expect.any(String) as unknown }],
    );
  });

  it("chooses nothing when the dialog is closed", async () => {
    const ctx = setup({ subtype: "warRoom", asked: null });

    const choice = await chooseRecruit(
      ctx.facility as never,
      ctx.deps,
      NOTHING_AHEAD,
    );

    expect(choice).toBeNull();
  });
});
