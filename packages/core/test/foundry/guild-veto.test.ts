import { describe, expect, it, vi } from "vitest";
import {
  installOrderHooks,
  type OrderActivity,
  type OrderDeps,
} from "../../src/foundry/orders.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: never[]) => unknown;

/** The order hooks of a client, with a facility of the given subtype. */
async function setup(subtype: string, isGM = false) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, subtype);
  await ensureStorage(world, character);
  const listeners = new Map<string, Listener>();
  const deps: OrderDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    messages: () => [],
    categoryOf: () => undefined,
    onError: vi.fn(),
    isGM: () => isGM,
    canManage: () => true,
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gmOnline: () => true,
  };
  installOrderHooks(
    {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, fn);
        return 1;
      },
    },
    deps,
  );
  const use = (order: string): unknown => {
    const activity: OrderActivity = { type: "order", order, item: facility };
    const pre = listeners.get("dnd5e.preUseActivity") as (
      a: OrderActivity,
    ) => unknown;
    return pre(activity);
  };
  return { world, facility, use };
}

const VETO = `${M}.orders.veto.no-guild`;

describe("a Guildhall's recruit order", () => {
  it("is refused before dnd5e's dialog while no guild is chosen", async () => {
    // Arrange
    const { world, use } = await setup("guildhall");

    // Act
    const allowed = use("recruit");

    // Assert
    expect(allowed).toBe(false);
    expect(world.notices).toEqual([
      { level: "warn", message: expect.stringContaining(VETO) as string },
    ]);
  });

  it("is refused for a GM too, and for a guild the module doesn't know", async () => {
    const { world, facility, use } = await setup("guildhall", true);
    await facility.setFlag(M, "guild", "pirates");

    expect(use("recruit")).toBe(false);
    expect(world.notices[0]?.message).toContain(VETO);
  });

  it("goes on once a guild is chosen", async () => {
    const { world, facility, use } = await setup("guildhall");
    await facility.setFlag(M, "guild", "thieves");

    expect(use("recruit")).toBeUndefined();
    expect(world.notices).toEqual([]);
  });

  it("leaves the Guildhall's other orders alone", async () => {
    const { world, use } = await setup("guildhall");

    expect(use("enlarge")).toBeUndefined();
    expect(world.notices).toEqual([]);
  });
});

describe("other rooms' recruit orders", () => {
  it.each(["barrack", "teleportationCircle", "warRoom"])(
    "are left alone in a %s",
    async (subtype) => {
      const { world, use } = await setup(subtype);

      expect(use("recruit")).toBeUndefined();
      expect(world.notices).toEqual([]);
    },
  );
});
