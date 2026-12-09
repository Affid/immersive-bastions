import { describe, expect, it, vi } from "vitest";
import type { ResearchNote } from "../../src/domain/research.ts";
import { markReplay } from "../../src/foundry/orders.ts";
import {
  installResearchAsk,
  type ResearchAskDeps,
} from "../../src/foundry/research-ask.ts";
import { characterWithFacility, fakeWorld, type FakeItem } from "../fakes.ts";

const M = "immersive-bastions";

type Listener = (...args: unknown[]) => unknown;

function setup(
  options: {
    subtype?: string;
    order?: string;
    note?: ResearchNote | null;
    used?: object | null;
    load?: () => Promise<never>;
  } = {},
) {
  const world = fakeWorld();
  const { facility } = characterWithFacility(
    world,
    options.subtype ?? "library",
  );
  const listeners: Listener[] = [];
  const activity = {
    id: "act1",
    type: "order",
    order: options.order ?? "research",
    item: facility,
  };
  const passedThrough: unknown[] = [];
  const use = vi.fn(() => {
    passedThrough.push(listeners.map((fn) => fn(activity))[0]);
    return Promise.resolve(options.used === undefined ? {} : options.used);
  });
  facility.system.activities = { get: () => ({ ...activity, use }) };
  const askNote = vi.fn((_question: unknown, _port: unknown) =>
    Promise.resolve(
      options.note === undefined
        ? ({ kind: "lore", topic: "The Crown of Horns" } as const)
        : options.note,
    ),
  );
  const deps: ResearchAskDeps = {
    port: world.port,
    onError: vi.fn(),
    outcomeAsk:
      options.load ??
      (() =>
        Promise.resolve({
          askNote,
          askDrinker: vi.fn(),
          askTrainees: vi.fn(),
          askGift: vi.fn(),
          askTheater: vi.fn(),
          askGarden: vi.fn(),
          askConstruct: vi.fn(),
        })),
  };
  installResearchAsk(
    {
      on: (_hook, fn) => {
        listeners.push(fn as Listener);
        return 1;
      },
    },
    deps,
  );
  const fireWith = (dialog?: object) =>
    listeners.map((fn) => fn(activity, {}, dialog)).find((r) => r === false);
  const fire = () => fireWith();
  return {
    world,
    facility,
    use,
    askNote,
    deps,
    fire,
    fireWith,
    passedThrough,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const noteOf = (facility: FakeItem): unknown =>
  facility.getFlag(M, "researchNote");

describe("asking before research at a lore room", () => {
  it("stops dnd5e's use, asks the topic, then issues the order with it", async () => {
    // Arrange
    const ctx = setup();

    // Act
    const result = ctx.fire();
    await flush();

    // Assert
    expect(result).toBe(false);
    expect(ctx.askNote).toHaveBeenCalledWith(
      { room: ctx.facility.name, kinds: ["lore"] },
      ctx.deps.port,
    );
    expect(noteOf(ctx.facility)).toEqual({
      kind: "lore",
      topic: "The Crown of Horns",
    });
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 0 } },
      { configure: false },
      {},
    );
    expect(ctx.passedThrough).toEqual([undefined]);
  });

  it("offers the Trophy Room's trinket and the Pub's spies", async () => {
    // Arrange
    const trophy = setup({ subtype: "trophyRoom", note: { kind: "trinket" } });
    const pub = setup({
      subtype: "pub",
      note: { kind: "spies", creature: "" },
    });

    // Act
    trophy.fire();
    pub.fire();
    await flush();

    // Assert
    expect(trophy.askNote.mock.calls[0]?.[0]).toMatchObject({
      kinds: ["lore", "trinket"],
    });
    expect(pub.askNote.mock.calls[0]?.[0]).toMatchObject({ kinds: ["spies"] });
    expect(noteOf(trophy.facility)).toEqual({ kind: "trinket" });
    expect(noteOf(pub.facility)).toEqual({ kind: "spies", creature: "" });
  });

  it("issues nothing when the dialog is closed", async () => {
    // Arrange
    const ctx = setup({ note: null });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
    expect(noteOf(ctx.facility)).toBeUndefined();
  });

  it("refuses a note of another room's kind", async () => {
    // Arrange
    const ctx = setup({ note: { kind: "trinket" } });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
    expect(noteOf(ctx.facility)).toBeUndefined();
  });

  it("clears the note when another hook refuses the order", async () => {
    // Arrange
    const ctx = setup({ used: null });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).toHaveBeenCalled();
    expect(noteOf(ctx.facility)).toBeUndefined();
  });

  it("lets a use without dnd5e's dialog through unasked", () => {
    // Arrange
    const ctx = setup();

    // Act
    const results = ctx.fireWith({ configure: false });

    // Assert
    expect(results).toBeUndefined();
    expect(ctx.askNote).not.toHaveBeenCalled();
  });

  it("leaves other rooms and orders to dnd5e", () => {
    expect(setup({ subtype: "smithy" }).fire()).toBeUndefined();
    expect(setup({ order: "maintain" }).fire()).toBeUndefined();
  });

  it("lets a run's replay through without asking", () => {
    // Arrange
    const ctx = setup();
    const unmark = markReplay(ctx.facility.uuid);

    // Act
    const result = ctx.fire();
    unmark();

    // Assert
    expect(result).toBeUndefined();
    expect(ctx.askNote).not.toHaveBeenCalled();
  });

  it("asks once when clicked twice", async () => {
    // Arrange
    const ctx = setup();

    // Act
    const first = ctx.fire();
    const second = ctx.fire();
    await flush();

    // Assert
    expect([first, second]).toEqual([false, false]);
    expect(ctx.askNote).toHaveBeenCalledTimes(1);
  });

  it("reports a dialog that fails to load and issues nothing", async () => {
    // Arrange
    const ctx = setup({ load: () => Promise.reject(new Error("gone")) });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.deps.onError).toHaveBeenCalled();
    expect(ctx.use).not.toHaveBeenCalled();
  });
});

describe("asking before the Noble Residence's Recruit", () => {
  async function residence(note: ResearchNote | null) {
    const ctx = setup({ subtype: "", order: "recruit", note });
    await ctx.facility.update({
      "system.identifier": "lords-alliance-noble-residence",
    });
    return ctx;
  }

  it("asks whom and from where, then issues 14 days with the news", async () => {
    // Arrange
    const news = { kind: "news", who: "Zara", place: "Waterdeep" } as const;
    const ctx = await residence(news);

    // Act
    const result = ctx.fire();
    await flush();

    // Assert
    expect(result).toBe(false);
    expect(ctx.askNote).toHaveBeenCalledWith(
      { room: ctx.facility.name, kinds: ["news"] },
      ctx.deps.port,
    );
    expect(noteOf(ctx.facility)).toEqual(news);
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 14, gold: 0 } },
      { configure: false },
      {},
    );
  });

  it("refuses a research note for the noble", async () => {
    // Arrange
    const ctx = await residence({ kind: "lore", topic: "Vecna" });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
  });

  it("leaves other rooms' recruits to their pickers", () => {
    expect(
      setup({ subtype: "barrack", order: "recruit" }).fire(),
    ).toBeUndefined();
  });
});

describe("asking before the Inquisitive Agency's Research", () => {
  async function agency(note: ResearchNote | null) {
    const ctx = setup({ subtype: "", order: "research", note });
    await ctx.facility.update({ "system.identifier": "inquisitive-agency" });
    return ctx;
  }

  it("asks whom to watch, then issues a bastion turn with the note", async () => {
    // Arrange
    const watch = { kind: "watch", person: "Baron Ilyan" } as const;
    const ctx = await agency(watch);

    // Act
    const result = ctx.fire();
    await flush();

    // Assert
    expect(result).toBe(false);
    expect(ctx.askNote).toHaveBeenCalledWith(
      { room: ctx.facility.name, kinds: ["watch"] },
      ctx.deps.port,
    );
    expect(noteOf(ctx.facility)).toEqual(watch);
    expect(ctx.use).toHaveBeenCalledWith(
      { costs: { days: 7, gold: 0 } },
      { configure: false },
      {},
    );
  });

  it("refuses a lore topic for the Agency", async () => {
    // Arrange
    const ctx = await agency({ kind: "lore", topic: "Vecna" });

    // Act
    ctx.fire();
    await flush();

    // Assert
    expect(ctx.use).not.toHaveBeenCalled();
  });
});
