import { describe, expect, it, vi } from "vitest";
import {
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
  } = {},
): Ctx {
  const world = fakeWorld();
  const { facility } = characterWithFacility(
    world,
    options.subtype ?? "menagerie",
    { defenders: { value: options.defenders ?? [], max: 16 } },
  );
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
      passedThrough.push(listeners.map((fn) => fn(activity))[0]);
    return Promise.resolve({});
  });
  facility.system.activities = { get: () => ({ ...activity, use }) };
  const deps: PickDeps = {
    port: world.port,
    onError: vi.fn(),
    browseActor: vi.fn(() =>
      Promise.resolve(options.pick === undefined ? BEAR : options.pick),
    ),
    confirm: vi.fn(() => Promise.resolve(options.confirm ?? true)),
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
  it("picks a creature in dnd5e's browser, then issues the order at its price", async () => {
    // Arrange
    const ctx = setup();

    // Act
    const result = ctx.fire();
    await flush();

    // Assert: dnd5e's own use was stopped, then replayed at the price
    expect(result).toBe(false);
    expect(ctx.deps.browseActor).toHaveBeenCalledWith(CREATURE_FILTERS);
    expect(vi.mocked(ctx.deps.confirm).mock.calls[0]?.[1]).toContain(
      '"gold":"1000"',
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
