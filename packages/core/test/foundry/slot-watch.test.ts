import { describe, expect, it, vi } from "vitest";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { installSlotWatch } from "../../src/foundry/slot-watch.ts";
import { characterWithFacility, fakeWorld, FakeActor } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

function watch(
  stored: Record<string, unknown> = {},
  serial?: (key: string, task: () => Promise<unknown>) => Promise<unknown>,
) {
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const services = vi.fn<LoadServices>(() => Promise.resolve(gmServices));
  const onError = vi.fn();
  installSlotWatch({
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
        return 1;
      },
    },
    port: world.port,
    settings: {
      register: vi.fn(),
      get: (_ns: string, key: string) => stored[key],
    },
    services,
    onError,
    ...(serial ? { serial: serial as never } : {}),
  });
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  return { world, services, onError, call };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const pubGoneVast = (ctx: ReturnType<typeof watch>) =>
  characterWithFacility(ctx.world, "pub", {
    size: "vast",
    hirelings: { value: ["Actor.old"], max: 1 },
  });

describe("installSlotWatch", () => {
  it("runs in the character's queue when given one", async () => {
    // Arrange
    const keys: string[] = [];
    const ctx = watch({}, (key, task) => {
      keys.push(key);
      return task();
    });
    const { character, facility } = pubGoneVast(ctx);

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(keys).toEqual([character.uuid]);
    expect(facility.system.hirelings).toMatchObject({ max: 4 });
  });

  it("raises a facility's slots and hires when its size changes", async () => {
    // Arrange
    const ctx = watch();
    const { facility } = pubGoneVast(ctx);

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(ctx.services).toHaveBeenCalledTimes(1);
    expect(facility.system.hirelings).toMatchObject({ max: 4 });
    expect(
      (facility.system.hirelings as { value: string[] }).value,
    ).toHaveLength(4);
    expect(ctx.onError).not.toHaveBeenCalled();
  });

  it("uses the GM's table and the auto-staffing setting", async () => {
    // Arrange: a table that gives a Smithy two slots at Vast; no hiring
    const ctx = watch({
      slotTable: {
        table: { smithy: { vast: { hirelings: 2, defenders: null } } },
      },
      autoStaff: false,
    });
    const { facility } = characterWithFacility(ctx.world, "smithy", {
      size: "vast",
      hirelings: { value: [], max: 1 },
    });

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(facility.system.hirelings).toEqual({ value: [], max: 2 });
  });

  it("does nothing on a client that isn't the active GM's", async () => {
    // Arrange
    const ctx = watch();
    ctx.world.gm = false;
    const { facility } = pubGoneVast(ctx);

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(ctx.services).not.toHaveBeenCalled();
    expect(facility.updates).toEqual([]);
  });

  it("does nothing for an item that isn't a facility", async () => {
    // Arrange
    const ctx = watch();
    const { character } = characterWithFacility(ctx.world);
    const sword = character.addItem({ name: "Sword", type: "weapon" });

    // Act
    ctx.call("updateItem", sword, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(ctx.services).not.toHaveBeenCalled();
  });

  it("does nothing for a facility no character holds", async () => {
    // Arrange
    const ctx = watch();
    const npc = new FakeActor({ name: "Innkeeper", type: "npc" });
    const facility = npc.addItem({ name: "Pub", type: "facility" });

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(ctx.services).not.toHaveBeenCalled();
  });

  it("does nothing without a size change, so its own update doesn't loop", async () => {
    // Arrange
    const ctx = watch();
    const { facility } = pubGoneVast(ctx);

    // Act
    ctx.call(
      "updateItem",
      facility,
      { system: { hirelings: { max: 4 } } },
      {},
      "u1",
    );
    ctx.call("updateItem", facility, { name: "Pub" }, {}, "u1");
    ctx.call("updateItem", facility, { system: "vast" }, {}, "u1");
    ctx.call("updateItem", facility, null, {}, "u1");
    await flush();

    // Assert
    expect(ctx.services).not.toHaveBeenCalled();
  });

  it("passes a failed load to onError", async () => {
    // Arrange
    const ctx = watch();
    const error = new Error("offline");
    ctx.services.mockRejectedValue(error);
    const { facility } = pubGoneVast(ctx);

    // Act
    ctx.call("updateItem", facility, { system: { size: "vast" } }, {}, "u1");
    await flush();

    // Assert
    expect(ctx.onError).toHaveBeenCalledExactlyOnceWith(error);
    expect(facility.updates).toEqual([]);
  });
});
