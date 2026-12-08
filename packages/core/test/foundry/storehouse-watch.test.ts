import { describe, expect, it, vi } from "vitest";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import { installStorehouseWatch } from "../../src/foundry/storehouse-watch.ts";
import { characterWithFacility, fakeWorld, FakeActor } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

function watch(
  gm = true,
  serial?: (key: string, task: () => Promise<unknown>) => Promise<unknown>,
) {
  const world = fakeWorld();
  world.gm = gm;
  const { character, facility } = characterWithFacility(world, "storehouse");
  const listeners = new Map<string, Listener[]>();
  const raiseStorehouses = vi.fn(() => Promise.resolve());
  const services = vi.fn(() =>
    Promise.resolve({ raiseStorehouses } as unknown as GmServices),
  );
  const onError = vi.fn();
  installStorehouseWatch({
    hooks: {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
        return 1;
      },
    },
    port: world.port,
    services,
    onError,
    ...(serial ? { serial: serial as never } : {}),
  });
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  const classItem = character.addItem({
    name: "Fighter",
    type: "class",
    system: { levels: 9 },
  });
  return {
    world,
    character,
    facility,
    classItem,
    services,
    raiseStorehouses,
    onError,
    call,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("installStorehouseWatch", () => {
  it("raises a character's when a facility or a class is made", async () => {
    // Arrange
    const ctx = watch();

    // Act
    ctx.call("createItem", ctx.facility, {}, "u1");
    ctx.call("createItem", ctx.classItem, {}, "u1");
    await flush();

    // Assert
    expect(ctx.raiseStorehouses.mock.calls).toEqual([
      [ctx.character],
      [ctx.character],
    ]);
  });

  it("raises a character's when its class levels change or a class goes", async () => {
    // Arrange
    const ctx = watch();

    // Act
    ctx.call("updateItem", ctx.classItem, { system: { levels: 10 } }, {}, "u1");
    ctx.call("updateItem", ctx.classItem, { name: "Champion" }, {}, "u1");
    ctx.call("deleteItem", ctx.classItem, {}, "u1");
    await flush();

    // Assert
    expect(ctx.raiseStorehouses).toHaveBeenCalledTimes(2);
  });

  it("runs in the character's queue when given one", async () => {
    const keys: string[] = [];
    const ctx = watch(true, (key, task) => {
      keys.push(key);
      return task();
    });

    ctx.call("createItem", ctx.facility, {}, "u1");
    await flush();

    expect(keys).toEqual([ctx.character.uuid]);
    expect(ctx.raiseStorehouses).toHaveBeenCalledTimes(1);
  });

  it("leaves other items, other actors and other clients alone", async () => {
    // Arrange
    const ctx = watch();
    const npc = new FakeActor({ name: "Guard", type: "npc" });
    const npcClass = npc.addItem({ name: "Fighter", type: "class" });
    const sword = ctx.character.addItem({ name: "Sword", type: "weapon" });
    const player = watch(false);

    // Act
    ctx.call("createItem", sword, {}, "u1");
    ctx.call("createItem", npcClass, {}, "u1");
    player.call("createItem", player.facility, {}, "u1");
    await flush();

    // Assert
    expect(ctx.raiseStorehouses).not.toHaveBeenCalled();
    expect(player.raiseStorehouses).not.toHaveBeenCalled();
    expect(player.services).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    const ctx = watch();
    ctx.raiseStorehouses.mockRejectedValueOnce(new Error("no"));

    ctx.call("createItem", ctx.facility, {}, "u1");
    await flush();

    expect(ctx.onError).toHaveBeenCalledTimes(1);
  });
});
