import { describe, expect, it, vi } from "vitest";
import type { GardenChange } from "../../src/domain/modes.ts";
import {
  applyGardenChange,
  gardenLabel,
  installGardenAsk,
  type GardenQuestion,
} from "../../src/foundry/garden-ask.ts";
import { markReplay } from "../../src/foundry/orders.ts";
import type { ResearchAskDeps } from "../../src/foundry/research-ask.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

type Listener = (...args: unknown[]) => unknown;

function setup(
  options: {
    subtype?: string;
    order?: string;
    size?: string;
    types?: readonly string[];
    pick?: object | null;
    used?: object | null;
  } = {},
) {
  const world = fakeWorld();
  const { facility } = characterWithFacility(
    world,
    options.subtype ?? "garden",
    { size: options.size ?? "roomy" },
  );
  if (options.types) void facility.setFlag(M, "gardenTypes", options.types);
  const listeners: Listener[] = [];
  const activity = {
    id: "act1",
    type: "order",
    order: options.order ?? "change",
    item: facility,
  };
  const use = vi.fn(() =>
    Promise.resolve(options.used === undefined ? {} : options.used),
  );
  facility.system.activities = { get: () => ({ ...activity, use }) };
  const pick =
    options.pick === undefined ? { slot: 0, type: "herb" } : options.pick;
  const askGarden = vi.fn(
    (_question: GardenQuestion, _port: unknown): Promise<GardenChange | null> =>
      Promise.resolve(pick as GardenChange | null),
  );
  const deps: ResearchAskDeps = {
    port: world.port,
    onError: vi.fn(),
    outcomeAsk: () =>
      Promise.resolve({
        askNote: vi.fn(),
        askDrinker: vi.fn(),
        askTrainees: vi.fn(),
        askGift: vi.fn(),
        askTheater: vi.fn(),
        askGarden,
        askConstruct: vi.fn(),
      }),
  };
  installGardenAsk(
    {
      on: (_hook, fn) => {
        listeners.push(fn as Listener);
        return 1;
      },
    },
    deps,
  );
  const fire = (dialog?: object) =>
    listeners.map((fn) => fn(activity, {}, dialog)).find((r) => r === false);
  return { world, facility, use, askGarden, deps, fire };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a Garden's Change order", () => {
  it("asks the new type, issues the order, then sets the type", async () => {
    const ctx = setup({ types: ["food"] });
    expect(ctx.fire()).toBe(false);
    await flush();
    expect(ctx.askGarden).toHaveBeenCalledWith(
      {
        room: ctx.facility.name,
        types: ["food"],
        slots: 1,
        options: ["decorative", "food", "herb", "poison"],
      },
      ctx.deps.port,
    );
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 21, gold: 0 } },
      { configure: false },
      {},
    );
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    expect(ctx.facility.getFlag(M, "gardenChange")).toBeUndefined();
  });

  it("changes nothing when the dialog is closed", async () => {
    const ctx = setup({ types: ["food"], pick: null });
    ctx.fire();
    await flush();
    expect(ctx.use).not.toHaveBeenCalled();
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["food"]);
  });

  it("changes nothing when another hook refuses the order", async () => {
    const ctx = setup({ types: ["food"], used: null });
    ctx.fire();
    await flush();
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["food"]);
    expect(ctx.facility.getFlag(M, "gardenChange")).toBeUndefined();
  });

  it("names which of a Vast Garden's two gardens changes", async () => {
    const ctx = setup({
      size: "vast",
      types: ["food", "herb"],
      pick: { slot: 1, type: "poison" },
    });
    ctx.fire();
    await flush();
    expect(ctx.askGarden.mock.calls[0]?.[0]).toMatchObject({ slots: 2 });
    expect(ctx.facility.getFlag(M, "gardenTypes")).toEqual(["food", "poison"]);
  });

  it("leaves other rooms, other orders, macros and replays alone", () => {
    expect(setup({ subtype: "greenhouse" }).fire()).toBeUndefined();
    expect(setup({ order: "harvest" }).fire()).toBeUndefined();
    expect(setup().fire({ configure: false })).toBeUndefined();
    const replay = setup();
    const unmark = markReplay(replay.facility.uuid);
    expect(replay.fire()).toBeUndefined();
    unmark();
  });

  it("asks once on a double click", async () => {
    const ctx = setup();
    expect(ctx.fire()).toBe(false);
    expect(ctx.fire()).toBe(false);
    await flush();
    expect(ctx.askGarden).toHaveBeenCalledOnce();
  });
});

describe("the gardens offered", () => {
  it("offers a Vast Garden's second garden only once the first has a type", async () => {
    const empty = setup({ size: "vast" });
    empty.fire();
    await flush();
    expect(empty.askGarden.mock.calls[0]?.[0]).toMatchObject({ slots: 1 });
    const one = setup({ size: "vast", types: ["food"] });
    one.fire();
    await flush();
    expect(one.askGarden.mock.calls[0]?.[0]).toMatchObject({ slots: 2 });
  });
});

describe("applyGardenChange", () => {
  it("fills the next garden for a Change queued for a garden not picked yet", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "garden", {
      size: "vast",
    });
    await applyGardenChange(facility as unknown as FacilityItem, {
      slot: 1,
      type: "herb",
    });
    expect(facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
  });

  it("ignores a second garden a Roomy Garden doesn't have", async () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "garden", {
      size: "roomy",
    });
    await facility.setFlag(M, "gardenTypes", ["food"]);
    await applyGardenChange(facility as unknown as FacilityItem, {
      slot: 1,
      type: "herb",
    });
    expect(facility.getFlag(M, "gardenTypes")).toEqual(["food"]);
  });

  it("keeps the types before, in the same update, for a cancel to put back", async () => {
    // Arrange
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "garden", {
      size: "roomy",
    });
    await facility.setFlag(M, "gardenTypes", ["food"]);
    await facility.setFlag(M, "gardenChange", { slot: 0, type: "herb" });
    const before = facility.updates.length;

    // Act
    await applyGardenChange(facility as unknown as FacilityItem, {
      slot: 0,
      type: "herb",
    });

    // Assert
    expect(facility.updates).toHaveLength(before + 1);
    expect(facility.getFlag(M, "gardenTypes")).toEqual(["herb"]);
    expect(facility.getFlag(M, "gardenBefore")).toEqual(["food"]);
    expect(facility.getFlag(M, "gardenChange")).toBeUndefined();
  });
});

describe("gardenLabel", () => {
  it("names the type and the garden", () => {
    const world = fakeWorld();
    expect(gardenLabel({ slot: 1, type: "poison" }, world.port)).toContain(
      "garden.queued",
    );
  });
});
