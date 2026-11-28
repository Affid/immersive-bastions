import { describe, expect, it, vi } from "vitest";
import { ensureRoomContainer } from "../../src/foundry/bastion-actor.ts";
import { roomsPart, type RoomsDeps } from "../../src/foundry/bastion-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data ? `${key}${JSON.stringify(data)}` : key;

async function setup(isGM = false) {
  const world = fakeWorld();
  const use = vi.fn(() => Promise.resolve({}));
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 3, max: 7, order: "craft", paid: true },
    hirelings: { value: ["Actor.h"], max: 2 },
  });
  const order = { id: "act", type: "order", order: "craft", use };
  (facility.system as Record<string, unknown>).activities = {
    get: (id: string) => (id === "act" ? order : undefined),
    values: () => [order],
  };
  const bastion = await ensureStorage(world, character);
  await ensureRoomContainer(bastion, facility as unknown as FacilityItem);
  const openPresets = vi.fn();
  const deps: RoomsDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => isGM,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
    categoryOf: () => undefined,
    boundRegions: () => [{ uuid: "Scene.s.Region.r", scene: "Keep" }],
    openPresets,
  };
  return { world, character, facility, bastion, deps, use, openPresets };
}

/** A panel whose click handler the test calls with a button. */
function panel() {
  const handlers: ((event: object) => void)[] = [];
  return {
    handlers,
    addEventListener: (event: string, fn: (event: object) => void) => {
      if (event === "click") handlers.push(fn);
    },
    querySelector: () => null,
    click(dataset: Record<string, string>) {
      const button = { dataset, disabled: false };
      for (const fn of handlers) fn({ target: { closest: () => button } });
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("roomsPart", () => {
  it("shows each room with its state, progress, staff and buttons", async () => {
    const { character, deps } = await setup(true);

    const html = roomsPart.html(character, deps, l);

    expect(html).toContain("Smithy");
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain("data-ib-room-storage=");
    expect(html).toContain('data-ib-room-order="');
    expect(html).toContain('data-ib-room-presets="Scene.s.Region.r"');
  });

  it("shows a visiting caster on its room's card", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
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
    await bastion.setFlag("immersive-bastions", "visits", {
      circleRoom000001: { daysLeft: 7 },
    });

    // Act
    const html = roomsPart.html(character, deps, l);

    // Assert
    expect(html).toContain("immersive-bastions.bastion.rooms.visit");
    expect(html).toContain("&quot;days&quot;:&quot;7&quot;");
    expect(html.match(/bastion\.rooms\.visit/g)).toHaveLength(1);
  });

  it("opens the room's storage", async () => {
    // Arrange
    const { character, bastion, facility, deps } = await setup();
    const container = bastion.items.find(
      (i) => i.getFlag("immersive-bastions", "facilityUuid") === facility.uuid,
    );
    const render = vi.fn();
    Object.assign(container ?? {}, { sheet: { render } });
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    // Act
    p.click({ ibRoomStorage: facility.id });

    // Assert
    expect(render).toHaveBeenCalledWith(true);
  });

  it("issues an order through dnd5e's own use", async () => {
    const { character, facility, deps, use } = await setup();
    const p = panel();
    const app = { render: vi.fn() };
    roomsPart.wire(p as unknown as Element, app, character, deps);

    p.click({ ibRoomOrder: `${facility.id}:act` });
    await flush();

    expect(use).toHaveBeenCalledTimes(1);
    expect(app.render).toHaveBeenCalled();
  });

  it("opens a room's presets for the GM", async () => {
    const { character, deps, openPresets } = await setup(true);
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({ ibRoomPresets: "Scene.s.Region.r" });

    expect(openPresets).toHaveBeenCalledWith("Scene.s.Region.r");
  });

  it("ignores clicks on anything else, and orders it can't find", async () => {
    const { character, deps, use } = await setup();
    const p = panel();
    roomsPart.wire(
      p as unknown as Element,
      { render: vi.fn() },
      character,
      deps,
    );

    p.click({});
    p.click({ ibRoomOrder: "nope:act" });
    p.click({ ibRoomStorage: "nope" });
    await flush();

    expect(use).not.toHaveBeenCalled();
    expect(deps.onError).not.toHaveBeenCalled();
  });
});
