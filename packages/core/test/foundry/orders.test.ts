import { describe, expect, it, vi } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  installOrderHooks,
  orderSettled,
  type MessageConfig,
  type OrderActivity,
  type OrderDeps,
  type OrderUsage,
} from "../../src/foundry/orders.ts";
import { awaitsPayment, setLocked } from "../../src/foundry/room-store.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
} from "../fakes.ts";
import type { FakeActor } from "../fakes.ts";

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

async function setup(settings: Partial<ModuleSettings> = {}, gp = 0) {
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
  };
  installOrderHooks(hooks, deps);
  const activity: OrderActivity = {
    type: "order",
    order: "craft",
    item: facility,
  };
  return { world, character, facility, bastion, hooks, activity, deps };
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
  ctx.hooks.call("dnd5e.postUseActivity", ctx.activity, usage, {});
  await flush();
  return { allowed: true, message };
}

const ledgerOf = (bastion: FakeActor) =>
  Object.values(
    (bastion.getFlag(M, "ledger") ?? {}) as Record<
      string,
      { status: string; amountGp: number }
    >,
  );

describe("issuing an order with a cost", () => {
  it("pays at once when the owner can afford it", async () => {
    // Arrange
    const ctx = await setup({}, 50);

    // Act
    const { allowed, message } = await issue(ctx, { costs: { gold: 20 } });

    // Assert
    expect(allowed).toBe(true);
    const stamped = message.data.flags?.[M] as { ledgerId?: unknown };
    expect(typeof stamped.ledgerId).toBe("string");
    expect(ctx.character.system.currency).toMatchObject({ gp: 30 });
    expect(ledgerOf(ctx.bastion)).toEqual([
      expect.objectContaining({ status: "paid", amountGp: 20 }),
    ]);
    expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(false);
  });

  it("waits for payment and freezes the room when the owner can't", async () => {
    const ctx = await setup({}, 5);

    await issue(ctx, { costs: { gold: 20 } });

    expect(ctx.character.system.currency).toMatchObject({ gp: 5 });
    expect(ledgerOf(ctx.bastion)).toEqual([
      expect.objectContaining({ status: "awaiting" }),
    ]);
    expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(true);
  });

  it("records a cost to be paid on completion without taking money", async () => {
    const ctx = await setup({ paymentTiming: "completion" }, 50);

    await issue(ctx, { costs: { gold: 20 } });

    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
    expect(ledgerOf(ctx.bastion)).toEqual([
      expect.objectContaining({ status: "locked" }),
    ]);
    expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(false);
  });

  it("does nothing for a free order", async () => {
    const ctx = await setup({}, 0);

    const { message } = await issue(ctx, { costs: { gold: 0 } });

    expect(message.data.flags).toBeUndefined();
    expect(ledgerOf(ctx.bastion)).toEqual([]);
  });

  it("refuses an order with a cost while the bastion isn't set up", async () => {
    // Arrange: the GM never came online to create the bastion actor
    const ctx = await setup({}, 50);
    await ctx.character.unsetFlag(M, "bastionActor");

    // Act
    const { allowed } = await issue(ctx, { costs: { gold: 20 } });

    // Assert
    expect(allowed).toBe(false);
    expect(ctx.world.notices).toContainEqual({
      level: "warn",
      message: "immersive-bastions.orders.noBastion",
    });
    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
  });

  it("still lets a free order through without a bastion", async () => {
    const ctx = await setup({}, 50);
    await ctx.character.unsetFlag(M, "bastionActor");

    const { allowed } = await issue(ctx, { costs: { gold: 0 } });

    expect(allowed).toBe(true);
  });

  it("doesn't charge a free order for an earlier order that was cancelled", async () => {
    // Arrange: a paid order passed the cost check, then another hook cancelled it
    const ctx = await setup({}, 50);
    ctx.hooks.call(
      "dnd5e.preActivityConsumption",
      ctx.activity,
      { costs: { gold: 20 } },
      { data: {} },
    );

    // Act: a free order now
    await issue(ctx, { costs: { gold: 0 } });

    // Assert
    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
    expect(Object.keys(ctx.bastion.getFlag(M, "ledger") ?? {})).toEqual([]);
  });
});

describe("orderSettled", () => {
  it("resolves once an issued order's cost is recorded and paid", async () => {
    // Arrange: the three hooks, without waiting afterwards
    const ctx = await setup({}, 50);
    const usage = { costs: { gold: 20 } };
    ctx.hooks.call("dnd5e.preUseActivity", ctx.activity);
    ctx.hooks.call("dnd5e.preActivityConsumption", ctx.activity, usage, {
      data: {},
    });
    ctx.hooks.call("dnd5e.postUseActivity", ctx.activity, usage, {});

    // Act
    await orderSettled(ctx.facility.uuid);

    // Assert
    expect(ledgerOf(ctx.bastion)).toEqual([
      expect.objectContaining({ status: "paid", amountGp: 20 }),
    ]);
  });

  it("resolves at once for a room with nothing being settled", async () => {
    await expect(orderSettled("Actor.x.Item.none")).resolves.toBeUndefined();
  });
});

describe("issuing an order while the owner is away", () => {
  const away = { away: true, canCommunicate: true };

  it("pays from the bastion's purse, not the owner's coins", async () => {
    // Arrange
    const ctx = await setup({}, 50);
    await ctx.bastion.update({
      "system.currency": { pp: 0, gp: 30, ep: 0, sp: 0, cp: 0 },
    });
    await ctx.bastion.setFlag(M, "presence", away);

    // Act
    await issue(ctx, { costs: { gold: 20 } });

    // Assert
    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 10 });
  });

  it("waits, and says why, when only the owner's coins could pay", async () => {
    // Arrange
    const ctx = await setup({}, 50);
    await ctx.bastion.setFlag(M, "presence", away);

    // Act
    await issue(ctx, { costs: { gold: 20 } });

    // Assert
    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
    expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(true);
    expect(ctx.world.notices.map((n) => n.message)).toContainEqual(
      expect.stringContaining("orders.awaitingPaymentAway"),
    );
  });

  it("uses the owner's coins when the rule is off", async () => {
    const ctx = await setup({ awayPaysFromPurse: false }, 50);
    await ctx.bastion.setFlag(M, "presence", away);

    await issue(ctx, { costs: { gold: 20 } });

    expect(ctx.character.system.currency).toMatchObject({ gp: 30 });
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
