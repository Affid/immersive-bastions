import { describe, expect, it, vi } from "vitest";
import { ensureRoomContainer } from "../../src/foundry/bastion-actor.ts";
import { storagePart } from "../../src/foundry/bastion-storage.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { TurnDeps } from "../../src/foundry/turn-engine.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key} ${JSON.stringify(data)}` : key;

const S = "immersive-bastions.storage";

async function setup(answer: GmAnswer = { ok: true, value: "taken" }) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  Object.assign(character, { name: "Arin Vale" });
  const bastion = await ensureStorage(world, character);
  const store = await ensureRoomContainer(
    bastion,
    facility as unknown as FacilityItem,
  );
  const sword = bastion.addItem({
    name: "Longsword",
    type: "weapon",
    system: { container: store.id },
  });
  const askGm = vi.fn(() => Promise.resolve(answer));
  const deps: TurnDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm,
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => false,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
  };
  return { world, character, bastion, store, sword, deps, askGm };
}

/** A panel whose click and drag handlers the test calls with a target. */
function panel() {
  const handlers = new Map<string, ((event: object) => void)[]>();
  return {
    addEventListener: (event: string, fn: (event: object) => void) => {
      handlers.set(event, [...(handlers.get(event) ?? []), fn]);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    fire(event: string, data: object) {
      for (const fn of handlers.get(event) ?? []) fn(data);
    },
    click(dataset: Record<string, string>) {
      const button = { dataset, disabled: false };
      this.fire("click", { target: { closest: () => button } });
      return button;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function wired(ctx: Awaited<ReturnType<typeof setup>>) {
  const p = panel();
  const app = { render: vi.fn() };
  storagePart.wire(p as unknown as Element, app, ctx.character, ctx.deps);
  return { p, app };
}

describe("storagePart", () => {
  it("is the Storage tab and lists the rooms' items", async () => {
    const { character, deps } = await setup();

    const html = storagePart.html(character, deps, l);

    expect(storagePart.tab).toBe("storage");
    expect(html).toContain("Longsword");
    expect(html).toContain("data-ib-store-take=");
  });

  it("starts with the purse, working in place, before the rooms", async () => {
    const { character, deps } = await setup();

    const html = storagePart.html(character, deps, l);

    expect(html).toContain("data-ib-coins-take");
    expect(html.indexOf("data-ib-coins-take")).toBeLessThan(
      html.indexOf("Longsword"),
    );
  });

  it("says so while the bastion isn't set up yet", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const html = storagePart.html(
      character,
      { port: world.port, canManage: () => true } as unknown as TurnDeps,
      l,
    );

    expect(html).toContain("immersive-bastions.bastion.notReady");
  });

  it("takes an item to the character through the take request, and says where it went", async () => {
    // Arrange
    const ctx = await setup();
    const { p, app } = wired(ctx);

    // Act
    p.click({ ibStoreTake: ctx.sword.id });
    await flush();

    // Assert
    expect(ctx.askGm).toHaveBeenCalledWith("take", {
      itemUuid: ctx.sword.uuid,
      targetUuid: ctx.character.uuid,
      containerId: null,
    });
    expect(ctx.world.notices).toEqual([
      {
        level: "info",
        message: `${S}.taken {"item":"Longsword","name":"Arin Vale"}`,
      },
    ]);
    expect(app.render).toHaveBeenCalled();
  });

  it("tells a refusal as the drop does, and lets the button be pressed again", async () => {
    // Arrange
    const ctx = await setup({ ok: true, value: "away" });
    const { p } = wired(ctx);

    // Act
    const button = p.click({ ibStoreTake: ctx.sword.id });
    await flush();

    // Assert
    expect(ctx.world.notices).toEqual([
      { level: "warn", message: "immersive-bastions.take.outcome.away" },
    ]);
    expect(button.disabled).toBe(false);
  });

  it("reports an error and lets the button be pressed again", async () => {
    const ctx = await setup();
    const failure = new Error("lost");
    ctx.askGm.mockRejectedValue(failure);
    const { p } = wired(ctx);

    const button = p.click({ ibStoreTake: ctx.sword.id });
    await flush();

    expect(ctx.deps.onError).toHaveBeenCalledWith(failure);
    expect(button.disabled).toBe(false);
  });

  it("asks nothing for an item that is gone", async () => {
    const ctx = await setup();
    const { p } = wired(ctx);

    p.click({ ibStoreTake: "gone" });

    expect(ctx.askGm).not.toHaveBeenCalled();
  });

  it("opens a storage's sheet", async () => {
    // Arrange
    const ctx = await setup();
    const render = vi.fn();
    Object.assign(ctx.store, { sheet: { render } });
    const { p } = wired(ctx);

    // Act
    p.click({ ibStoreOpen: ctx.store.id });

    // Assert
    expect(render).toHaveBeenCalledWith(true);
  });

  it("drags an item as Foundry's item drag data, so a sheet's drop takes it", async () => {
    // Arrange
    const ctx = await setup();
    const { p } = wired(ctx);
    const setData = vi.fn();
    const row = { dataset: { ibDrag: ctx.sword.uuid } };

    // Act
    p.fire("dragstart", {
      target: { closest: () => row },
      dataTransfer: { setData },
    });

    // Assert
    expect(setData).toHaveBeenCalledWith(
      "text/plain",
      JSON.stringify({ type: "Item", uuid: ctx.sword.uuid }),
    );
  });

  it("leaves a drag that isn't a stored item's alone", async () => {
    const ctx = await setup();
    const { p } = wired(ctx);
    const setData = vi.fn();

    p.fire("dragstart", {
      target: { closest: () => null },
      dataTransfer: { setData },
    });

    expect(setData).not.toHaveBeenCalled();
  });
});
