import { describe, expect, it, vi } from "vitest";
import { recordFor } from "../../src/domain/order-record.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  cancelOrderAsked,
  takeBackMaintain,
  tellCancelled,
  wireOrderButtons,
  type OrderUiDeps,
} from "../../src/foundry/order-actions.ts";
import type { DialogWait } from "../../src/foundry/order-cancel-ask.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const T = "immersive-bastions.orderChange";

async function setup(answer: GmAnswer = { ok: true, value: { gold: 15 } }) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: 10, order: "craft", paid: true },
    craft: { item: null, quantity: 1 },
  });
  const bastion = await ensureStorage(world, character);
  const record = recordFor(
    {
      order: "craft",
      days: 10,
      craftItem: null,
      quantity: 1,
      buildingSize: null,
      size: "roomy",
      special: true,
      trade: null,
    },
    { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "player1" },
  );
  await bastion.setFlag(M, `orderRecords.${facility.id}`, record);
  const askGm = vi.fn(() => Promise.resolve(answer));
  const deps: OrderUiDeps = {
    port: world.port,
    askGm,
    isGM: () => false,
    onError: vi.fn(),
  };
  return { world, character, facility, deps, askGm };
}

/** Foundry's dialog, answered at once. */
const answered =
  (value: unknown): DialogWait =>
  () =>
    Promise.resolve(value);

describe("cancelOrderAsked", () => {
  it("asks the GM's client to cancel once the owner agrees", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const done = await cancelOrderAsked(
      ctx.character,
      ctx.facility.id,
      false,
      ctx.deps,
      answered({ refund: null }),
    );

    // Assert
    expect(done).toBe(true);
    expect(ctx.askGm).toHaveBeenCalledWith("orderChange", {
      characterUuid: ctx.character.uuid,
      how: "cancel",
      facilityId: ctx.facility.id,
    });
  });

  it("sends a GM's refund choice", async () => {
    const ctx = await setup();

    await cancelOrderAsked(
      ctx.character,
      ctx.facility.id,
      false,
      ctx.deps,
      answered({ refund: false }),
    );

    expect(ctx.askGm).toHaveBeenCalledWith(
      "orderChange",
      expect.objectContaining({ refund: false }),
    );
  });

  it("opens dnd5e's order choice after a cancel for Change", async () => {
    const ctx = await setup();
    const use = vi.fn(() => Promise.resolve());
    Object.assign(ctx.facility, { use });

    await cancelOrderAsked(
      ctx.character,
      ctx.facility.id,
      true,
      ctx.deps,
      answered({ refund: null }),
    );

    expect(use).toHaveBeenCalledWith({ chooseActivity: true });
  });

  it("sends nothing when the order is kept or gone", async () => {
    const ctx = await setup();

    const kept = await cancelOrderAsked(
      ctx.character,
      ctx.facility.id,
      false,
      ctx.deps,
      answered("keep"),
    );
    const gone = await cancelOrderAsked(
      ctx.character,
      "nope",
      false,
      ctx.deps,
      answered({ refund: null }),
    );

    expect([kept, gone]).toEqual([false, false]);
    expect(ctx.askGm).not.toHaveBeenCalled();
  });

  it("doesn't change after a refusal", async () => {
    const ctx = await setup({ ok: false, code: "locked" });
    const use = vi.fn(() => Promise.resolve());
    Object.assign(ctx.facility, { use });

    const done = await cancelOrderAsked(
      ctx.character,
      ctx.facility.id,
      true,
      ctx.deps,
      answered({ refund: null }),
    );

    expect(done).toBe(false);
    expect(use).not.toHaveBeenCalled();
  });
});

describe("tellCancelled", () => {
  it("says the order is cancelled, and the gold that went back", async () => {
    const { world } = await setup();

    tellCancelled({ ok: true, value: { gold: 15 } }, "Smithy", world.port);
    tellCancelled({ ok: true, value: { gold: 0 } }, "Smithy", world.port);

    expect(world.notices).toEqual([
      {
        level: "info",
        message: `${T}.done {"room":"Smithy"} ${T}.doneGold {"gold":"15"}`,
      },
      { level: "info", message: `${T}.done {"room":"Smithy"}` },
    ]);
  });

  it("warns with the refusal", async () => {
    const { world } = await setup();

    const done = tellCancelled(
      { ok: false, code: "locked" },
      "Smithy",
      world.port,
    );

    expect(done).toBe(false);
    expect(world.notices[0]).toMatchObject({ level: "warn" });
    expect(world.notices[0]?.message).toContain("gm.refused.locked");
  });
});

describe("takeBackMaintain", () => {
  it("asks the GM's client and says Maintain is taken back", async () => {
    const ctx = await setup({ ok: true, value: "taken-back" });

    await takeBackMaintain(ctx.character, ctx.deps);

    expect(ctx.askGm).toHaveBeenCalledWith("orderChange", {
      characterUuid: ctx.character.uuid,
      how: "back",
    });
    expect(ctx.world.notices).toEqual([
      { level: "info", message: `${M}.turns.maintain.taken-back` },
    ]);
  });

  it("warns when Maintain was locked already, or refused", async () => {
    const locked = await setup({ ok: true, value: "locked" });
    const refused = await setup({ ok: false, code: "forbidden" });

    await takeBackMaintain(locked.character, locked.deps);
    await takeBackMaintain(refused.character, refused.deps);

    expect(locked.world.notices[0]).toEqual({
      level: "warn",
      message: `${M}.turns.maintain.locked`,
    });
    expect(refused.world.notices[0]?.level).toBe("warn");
  });
});

describe("wireOrderButtons", () => {
  function panelWith(dataset: Record<string, string>) {
    const clicks: ((event: unknown) => void)[] = [];
    const button = { dataset, disabled: false };
    const panel = {
      addEventListener: (_type: string, fn: (event: unknown) => void) =>
        clicks.push(fn),
    };
    const click = (hit: boolean) => {
      for (const fn of clicks)
        fn({ target: { closest: () => (hit ? button : null) } });
    };
    return { panel, button, click };
  }

  it("cancels from a card's button, then draws the window again", async () => {
    // Arrange: Foundry's dialog is missing here, so the order is kept
    const ctx = await setup();
    const { panel, button, click } = panelWith({ ibOrderCancel: "f1" });
    const app = { render: vi.fn() };

    // Act
    wireOrderButtons(panel as never, app, ctx.character, ctx.deps);
    click(true);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Assert
    expect(button.disabled).toBe(true);
    expect(app.render).toHaveBeenCalledOnce();
    expect(ctx.askGm).not.toHaveBeenCalled();
  });

  it("leaves other clicks alone", async () => {
    const ctx = await setup();
    const { panel, click } = panelWith({});
    const app = { render: vi.fn() };

    wireOrderButtons(panel as never, app, ctx.character, ctx.deps);
    click(false);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(app.render).not.toHaveBeenCalled();
  });
});
