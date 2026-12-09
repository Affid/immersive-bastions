import { afterEach, describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { RECORD_ACTION } from "../../src/foundry/gm-record.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  installOrderHooks,
  markReplay,
  orderSettled,
  type MessageConfig,
  type OrderActivity,
  type OrderDeps,
  type OrderUsage,
} from "../../src/foundry/orders.ts";
import { setLocked } from "../../src/foundry/room-store.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
  stubNumberFormat,
} from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

function hookBus() {
  const listeners = new Map<string, Listener>();
  return {
    on(hook: string, fn: Listener): number {
      listeners.set(hook, fn);
      return 1;
    },
    call(hook: string, ...args: unknown[]): unknown {
      return (
        listeners.get(hook) as ((...a: unknown[]) => unknown) | undefined
      )?.(...args);
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Answering {
  readonly answer?: GmAnswer;
  readonly gmOnline?: boolean;
}

async function setup(
  settings: Partial<ModuleSettings> = {},
  gp = 0,
  answering: Answering = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  await character.update({ "system.currency.gp": gp });
  const bastion = await ensureStorage(world, character);
  const hooks = hookBus();
  const deps: OrderDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    messages: () => [],
    categoryOf: () => "armaments",
    onError: vi.fn(),
    isGM: () => false,
    canManage: () => true,
    askGm: vi.fn((): Promise<GmAnswer> =>
      Promise.resolve(answering.answer ?? { ok: true }),
    ),
    gmOnline: () => answering.gmOnline ?? true,
  };
  installOrderHooks(hooks, deps);
  const activity: OrderActivity = {
    type: "order",
    order: "craft",
    item: facility,
  };
  const cardId = "card1" as string | null;
  return {
    world,
    character,
    facility,
    bastion,
    hooks,
    activity,
    deps,
    cardId,
  };
}

/** Runs an order through the three hooks as dnd5e's use() does. */
async function issue(
  ctx: Awaited<ReturnType<typeof setup>>,
  usage: OrderUsage,
): Promise<{ allowed: boolean; message: MessageConfig }> {
  const message: MessageConfig = { data: {} };
  if (ctx.hooks.call("dnd5e.preUseActivity", ctx.activity) === false)
    return { allowed: false, message };
  if (
    ctx.hooks.call(
      "dnd5e.preActivityConsumption",
      ctx.activity,
      usage,
      message,
    ) === false
  )
    return { allowed: false, message };
  ctx.hooks.call("dnd5e.postUseActivity", ctx.activity, usage, {
    message: ctx.cardId === null ? null : { id: ctx.cardId },
  });
  await flush();
  return { allowed: true, message };
}

const recorded = (value: object): GmAnswer => ({
  ok: true,
  value: {
    status: "paid",
    costGp: 200,
    days: 10,
    corrected: false,
    purseOnly: false,
    ...value,
  },
});

describe("asking the GM to record an order", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the ids and the base item choice, never an amount", async () => {
    const ctx = await setup({}, 500);

    await issue(ctx, {
      costs: { gold: 0, days: 1 },
      craft: { item: null, buyBaseItem: true },
    });

    expect(ctx.deps.askGm).toHaveBeenCalledWith(RECORD_ACTION, {
      characterUuid: ctx.character.uuid,
      facilityId: ctx.facility.id,
      messageId: "card1",
      buyBaseItem: true,
      replay: false,
    });
  });

  it("marks a run's replay of a planned order", async () => {
    const ctx = await setup({}, 500);
    const unmark = markReplay(ctx.facility.uuid);

    await issue(ctx, { costs: { gold: 5 } });
    unmark();
    await issue(ctx, { costs: { gold: 5 } });

    const calls = vi.mocked(ctx.deps.askGm).mock.calls;
    expect(calls[0]?.[1]).toMatchObject({ replay: true });
    expect(calls[1]?.[1]).toMatchObject({ replay: false });
  });

  it("says nothing more when the GM's client paid it as typed", async () => {
    const ctx = await setup({}, 500, { answer: recorded({}) });

    await issue(ctx, { costs: { gold: 200 } });

    expect(ctx.world.notices).toEqual([]);
  });

  it("tells the player when the rules changed the numbers", async () => {
    // Arrange
    stubNumberFormat();
    const ctx = await setup({}, 5000, {
      answer: recorded({ corrected: true, costGp: 2000 }),
    });

    // Act
    await issue(ctx, { costs: { gold: 1 } });

    // Assert: the figure has its thousands separator
    expect(ctx.world.notices).toContainEqual({
      level: "info",
      message: expect.stringContaining("orders.corrected") as string,
    });
    expect(ctx.world.notices[0]?.message).toContain('"gold":"2,000"');
  });

  it.each([
    [false, "orders.awaitingPayment "],
    [true, "orders.awaitingPaymentAway"],
  ])(
    "tells the player the room waits (purse only: %s)",
    async (purseOnly, key) => {
      const ctx = await setup({}, 0, {
        answer: recorded({ status: "awaiting", purseOnly }),
      });

      await issue(ctx, { costs: { gold: 200 } });

      expect(ctx.world.notices[0]?.message).toContain(key);
    },
  );

  it("passes on the GM's refusal in the player's words", async () => {
    const ctx = await setup({}, 500, { answer: { ok: false, code: "caps" } });

    await issue(ctx, { costs: { gold: 200 } });

    expect(ctx.world.notices[0]).toMatchObject({ level: "warn" });
    expect(ctx.world.notices[0]?.message).toContain("gm.refused.caps");
  });

  it("reads an unknown refusal as a failure", async () => {
    const ctx = await setup({}, 500, { answer: { ok: false, code: "odd" } });

    await issue(ctx, { costs: { gold: 200 } });

    expect(ctx.world.notices[0]?.message).toContain("gm.refused.failed");
  });

  it("asks nothing when dnd5e made no card", async () => {
    const ctx = await setup({}, 500);
    ctx.cardId = null;

    await issue(ctx, { costs: { gold: 200 } });

    expect(ctx.deps.askGm).not.toHaveBeenCalled();
  });
});

describe("with no GM online", () => {
  it("refuses an order that always costs something", async () => {
    const ctx = await setup({}, 500, { gmOnline: false });

    const { allowed } = await issue(ctx, { costs: { gold: 0 } });

    expect(allowed).toBe(false);
    expect(ctx.world.notices[0]?.message).toBe(
      "immersive-bastions.orders.needsGm",
    );
  });

  it("refuses another order that costs something", async () => {
    const ctx = await setup({}, 500, { gmOnline: false });
    ctx.activity = { ...ctx.activity, order: "trade" };

    const { allowed } = await issue(ctx, { costs: { gold: 30 } });

    expect(allowed).toBe(false);
  });

  it("lets a free order through, with nothing to record", async () => {
    const ctx = await setup({}, 500, { gmOnline: false });
    ctx.activity = { ...ctx.activity, order: "research" };

    const { allowed } = await issue(ctx, { costs: { gold: 0 } });

    expect(allowed).toBe(true);
    expect(ctx.deps.askGm).not.toHaveBeenCalled();
  });
});

describe("orderSettled", () => {
  it("resolves once the GM's client answered", async () => {
    let answer = (_a: GmAnswer): void => undefined;
    const ctx = await setup({}, 500);
    vi.mocked(ctx.deps.askGm).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const message: MessageConfig = { data: {} };
    ctx.hooks.call("dnd5e.preActivityConsumption", ctx.activity, {}, message);
    ctx.hooks.call(
      "dnd5e.postUseActivity",
      ctx.activity,
      {},
      {
        message: { id: "card1" },
      },
    );
    let settled = false;
    void orderSettled(ctx.facility.uuid).then(() => {
      settled = true;
    });

    await flush();
    expect(settled).toBe(false);
    answer({ ok: true });
    await flush();

    expect(settled).toBe(true);
  });

  it("resolves at once for a room with nothing being settled", async () => {
    await expect(orderSettled("Actor.x.Item.y")).resolves.toBeUndefined();
  });
});

describe("a room that can't take orders", () => {
  type Setup = Awaited<ReturnType<typeof setup>>;

  it.each([
    [
      "waiting for payment",
      ({ bastion, facility }: Setup) =>
        bastion.setFlag(
          M,
          "ledger.e",
          createEntry({
            id: "e",
            facilityId: facility.id,
            source: "order",
            order: "craft",
            amountGp: 20,
            status: "awaiting",
            createdAt: 0,
          }),
        ),
    ],
    [
      "holding unpaid results",
      ({ bastion, facility }: Setup) =>
        setLocked(bastion, facility.id, {
          items: [],
          ledgerId: "e",
          completedAt: 1,
        }),
    ],
  ])("refuses a new order while %s", async (_name, arrange) => {
    const ctx = await setup({}, 50);
    await arrange(ctx);

    const { allowed } = await issue(ctx, { costs: { gold: 20 } });

    expect(allowed).toBe(false);
    expect(ctx.world.notices[0]?.level).toBe("warn");
  });
});

describe("the crafting limits", () => {
  function withItem(
    ctx: Awaited<ReturnType<typeof setup>>,
    system: object,
  ): string {
    const item = new FakeItem({ name: "Thing", type: "weapon", system });
    ctx.world.documents.set("Item.thing", item);
    return "Item.thing";
  }

  it("refuse a Rare item", async () => {
    const ctx = await setup({}, 5000);
    const uuid = withItem(ctx, { rarity: "rare", properties: ["mgc"] });

    const { allowed } = await issue(ctx, {
      costs: { gold: 2000 },
      craft: { item: uuid },
    });

    expect(allowed).toBe(false);
    expect(
      ctx.world.notices.some(
        (n) => n.level === "warn" && n.message.includes("caps.rarity"),
      ),
    ).toBe(true);
  });

  it("allow an Uncommon armament", async () => {
    const ctx = await setup({}, 500);
    const uuid = withItem(ctx, { rarity: "uncommon", properties: ["mgc"] });

    const { allowed } = await issue(ctx, {
      costs: { gold: 200 },
      craft: { item: uuid },
    });

    expect(allowed).toBe(true);
  });

  it("are skipped when the GM switched them off", async () => {
    const ctx = await setup({ enforceCaps: false }, 5000);
    const uuid = withItem(ctx, { rarity: "legendary", properties: ["mgc"] });

    const { allowed } = await issue(ctx, {
      costs: { gold: 0 },
      craft: { item: uuid },
    });

    expect(allowed).toBe(true);
  });

  it("refuse an order when the item can't be read", async () => {
    const ctx = await setup({}, 50);

    const { allowed } = await issue(ctx, {
      costs: { gold: 0 },
      craft: { item: "Item.unloaded" },
    });

    expect(allowed).toBe(false);
    expect(ctx.world.notices[0]?.message).toBe(
      "immersive-bastions.caps.unreadable",
    );
  });
});

describe("the rooms' own lists (M6 part 4)", () => {
  function withDoc(
    ctx: Awaited<ReturnType<typeof setup>>,
    uuid: string,
    type: string,
    system: object,
  ): string {
    ctx.world.documents.set(uuid, new FakeItem({ name: uuid, type, system }));
    return uuid;
  }

  const warned = (ctx: Awaited<ReturnType<typeof setup>>, key: string) =>
    ctx.world.notices.some(
      (n) => n.level === "warn" && n.message.includes(key),
    );

  it("let the Smithy make Caltrops and refuse Rope, naming the tool", async () => {
    const ctx = await setup({}, 50);
    const caltrops = withDoc(ctx, "Item.caltrops", "consumable", {
      identifier: "caltrops",
    });
    const rope = withDoc(ctx, "Item.rope", "consumable", {
      identifier: "rope",
    });

    expect((await issue(ctx, { craft: { item: caltrops } })).allowed).toBe(
      true,
    );
    expect((await issue(ctx, { craft: { item: rope } })).allowed).toBe(false);
    expect(warned(ctx, "crafts.elsewhere")).toBe(true);
  });

  it("let an item no list knows go on, telling the player the GM decides", async () => {
    const ctx = await setup({}, 50);
    const widget = withDoc(ctx, "Item.widget", "loot", {
      identifier: "widget",
    });

    expect((await issue(ctx, { craft: { item: widget } })).allowed).toBe(true);
    expect(
      ctx.world.notices.some(
        (n) => n.level === "info" && n.message.includes("crafts.unlisted"),
      ),
    ).toBe(true);
  });

  it("ask a Workshop with no tools to pick them first", async () => {
    const ctx = await setup({}, 50);
    await ctx.facility.update({ "system.type.subtype": "workshop" });
    const rope = withDoc(ctx, "Item.rope", "consumable", {
      identifier: "rope",
    });

    expect((await issue(ctx, { craft: { item: rope } })).allowed).toBe(false);
    expect(warned(ctx, "crafts.noTools")).toBe(true);

    await ctx.facility.setFlag(M, "workshopTools", ["weaver"]);
    expect((await issue(ctx, { craft: { item: rope } })).allowed).toBe(true);
  });

  it("check a harvest against the Garden's type", async () => {
    const ctx = await setup({}, 0);
    await ctx.facility.update({ "system.type.subtype": "garden" });
    const harvest = { ...ctx.activity, order: "harvest" };
    const run = { ...ctx, activity: harvest };
    const rations = withDoc(ctx, "Item.rations", "consumable", {
      identifier: "rations",
    });

    expect((await issue(run, { craft: { item: rations } })).allowed).toBe(
      false,
    );
    expect(warned(ctx, "crafts.noType")).toBe(true);

    await ctx.facility.setFlag(M, "gardenTypes", ["herb"]);
    expect((await issue(run, { craft: { item: rations } })).allowed).toBe(
      false,
    );
    expect(warned(ctx, "crafts.notHarvest")).toBe(true);

    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    expect((await issue(run, { craft: { item: rations } })).allowed).toBe(true);
  });

  it("are skipped with the crafting caps switched off", async () => {
    const ctx = await setup({ enforceCaps: false }, 50);
    const rope = withDoc(ctx, "Item.rope", "consumable", {
      identifier: "rope",
    });

    expect((await issue(ctx, { craft: { item: rope } })).allowed).toBe(true);
  });
});

describe("other activities", () => {
  it("are left alone", async () => {
    const ctx = await setup({}, 50);
    const attack = { type: "attack", item: ctx.facility };

    expect(ctx.hooks.call("dnd5e.preUseActivity", attack)).toBeUndefined();
    expect(
      ctx.hooks.call("dnd5e.preActivityConsumption", attack, {}, { data: {} }),
    ).toBeUndefined();
  });
});
