import { describe, expect, it, vi } from "vitest";
import { recordFor, type OrderRecord } from "../../src/domain/order-record.ts";
import { rowOrders, wireOrders } from "../../src/foundry/console-orders.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const T = "immersive-bastions.orderChange.console";

const record = (extra: Partial<OrderRecord> = {}): OrderRecord => ({
  ...recordFor(
    {
      order: "craft",
      days: 10,
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "",
      special: true,
      trade: null,
    },
    { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "player1" },
  ),
  ...extra,
});

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: 10, order: "craft", paid: true },
    craft: { item: null, quantity: 1 },
  });
  const bastion = await ensureStorage(world, character);
  return { world, character, facility, bastion };
}

describe("rowOrders", () => {
  it("counts open orders and an open Maintain, and locked records", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, record());
    await ctx.bastion.setFlag(
      M,
      "orderRecords.other1",
      record({ lockedAt: 3 }),
    );
    await ctx.bastion.setFlag(M, "turnRecord", {
      mode: "maintain",
      eventRolled: false,
      idleTurns: 0,
    });

    // Act
    const orders = rowOrders(ctx.character, ctx.bastion, {
      port: ctx.world.port,
      settings: () => DEFAULT_SETTINGS,
    });

    // Assert
    expect(orders).toMatchObject({ changeOrders: true, open: 2, locked: 1 });
    expect(orders.lines).toHaveLength(1);
  });

  it("counts no open Maintain with the setting off", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "turnRecord", {
      mode: "maintain",
      eventRolled: false,
      idleTurns: 0,
    });

    const orders = rowOrders(ctx.character, ctx.bastion, {
      port: ctx.world.port,
      settings: () => ({ ...DEFAULT_SETTINGS, changeOrders: false }),
    });

    expect(orders).toMatchObject({ changeOrders: false, open: 0 });
  });
});

/** Content whose buttons the test clicks by their selector. */
function content(buttons: Record<string, Record<string, string>[]>) {
  const made = new Map<string, { click: () => void; disabled: boolean }[]>();
  const find = (selector: string) =>
    (buttons[selector] ?? []).map((dataset) => {
      const button = {
        dataset,
        disabled: false,
        click: () => undefined as unknown,
        addEventListener: (_t: string, fn: () => void) => {
          button.click = fn;
        },
      };
      made.set(selector, [...(made.get(selector) ?? []), button]);
      return button;
    });
  return {
    root: {
      querySelector: (selector: string) => find(selector)[0] ?? null,
      querySelectorAll: (selector: string) => find(selector),
    },
    click: (selector: string, index = 0) =>
      made.get(selector)?.[index]?.click(),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function deps(world: ReturnType<typeof fakeWorld>, answer: GmAnswer) {
  return {
    port: world.port,
    isGM: () => true,
    askGm: vi.fn(() => Promise.resolve(answer)),
    onError: vi.fn(),
  };
}

describe("wireOrders", () => {
  it("locks one character's orders from its row, and says how many", async () => {
    // Arrange
    const world = fakeWorld();
    const d = deps(world, { ok: true, value: { count: 2, maintain: true } });
    const c = content({
      "[data-ib-orders-lock]": [{ ibOrdersLock: "Actor.a" }],
    });

    // Act
    wireOrders(c.root, d);
    c.click("[data-ib-orders-lock]");
    await flush();

    // Assert
    expect(d.askGm).toHaveBeenCalledWith("orderChange", {
      characterUuid: "Actor.a",
      how: "lock",
    });
    expect(world.notices).toEqual([
      { level: "info", message: `${T}.locked {"count":"3"}` },
    ]);
  });

  it("asks once when Lock, Lock orders or Unlock is pressed twice", async () => {
    // Arrange
    const world = fakeWorld();
    const d = deps(world, { ok: true, value: { count: 1, maintain: false } });
    const c = content({
      "[data-ib-console='lock']": [{}],
      "[data-ib-orders-lock]": [{ ibOrdersLock: "Actor.a" }],
      "[data-ib-orders-unlock]": [{ ibOrdersUnlock: "Actor.b" }],
    });
    wireOrders(c.root, d);

    // Act
    for (const selector of [
      "[data-ib-console='lock']",
      "[data-ib-orders-lock]",
      "[data-ib-orders-unlock]",
    ]) {
      c.click(selector);
      c.click(selector);
    }
    await flush();

    // Assert
    expect(d.askGm).toHaveBeenCalledTimes(3);
  });

  it("locks every row with something open from the toolbar", async () => {
    const world = fakeWorld();
    const d = deps(world, { ok: true, value: { count: 1, maintain: false } });
    const c = content({
      "[data-ib-console='lock']": [{}],
      "[data-ib-orders-lock]": [
        { ibOrdersLock: "Actor.a" },
        { ibOrdersLock: "Actor.b" },
      ],
    });

    wireOrders(c.root, d);
    c.click("[data-ib-console='lock']");
    await flush();

    expect(d.askGm).toHaveBeenCalledTimes(2);
    expect(world.notices).toEqual([
      { level: "info", message: `${T}.locked {"count":"2"}` },
    ]);
  });

  it("unlocks a character's orders", async () => {
    const world = fakeWorld();
    const d = deps(world, { ok: true, value: { count: 1, maintain: false } });
    const c = content({
      "[data-ib-orders-unlock]": [{ ibOrdersUnlock: "Actor.a" }],
    });

    wireOrders(c.root, d);
    c.click("[data-ib-orders-unlock]");
    await flush();

    expect(d.askGm).toHaveBeenCalledWith("orderChange", {
      characterUuid: "Actor.a",
      how: "unlock",
    });
    expect(world.notices[0]?.message).toBe(`${T}.unlocked {"count":"1"}`);
  });

  it("warns with a refusal", async () => {
    const world = fakeWorld();
    const d = deps(world, { ok: false, code: "forbidden" });
    const c = content({
      "[data-ib-orders-lock]": [{ ibOrdersLock: "Actor.a" }],
    });

    wireOrders(c.root, d);
    c.click("[data-ib-orders-lock]");
    await flush();

    expect(world.notices[0]?.level).toBe("warn");
  });

  it("asks before cancelling from the table, finding the character", async () => {
    // Arrange: no Foundry dialog here, so the order is kept
    const ctx = await setup();
    const d = deps(ctx.world, { ok: true, value: { gold: 0 } });
    const c = content({
      "[data-ib-order-cancel]": [
        { ibOrderCancel: ctx.facility.id, ibOrderUuid: ctx.character.uuid },
        { ibOrderCancel: ctx.facility.id, ibOrderUuid: "Actor.gone" },
      ],
    });

    // Act
    wireOrders(c.root, d);
    c.click("[data-ib-order-cancel]");
    c.click("[data-ib-order-cancel]", 1);
    await flush();

    // Assert
    expect(d.askGm).not.toHaveBeenCalled();
    expect(d.onError).not.toHaveBeenCalled();
  });
});
