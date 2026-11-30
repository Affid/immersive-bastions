import { describe, expect, it } from "vitest";
import {
  addOrder,
  EMPTY_ROOM,
  isFull,
  MAX_QUEUE,
  MAX_ROOMS,
  moveOrder,
  planCosts,
  readWeekPlan,
  removeOrder,
  roomOf,
  setRepeat,
  storedRoom,
  takeNext,
  type QueuedOrder,
  type WeekPlan,
} from "../../src/domain/week-plan.ts";

const order = (id: string, gold = 10): QueuedOrder => ({
  id,
  activityId: "dnd5eFacOrder000",
  order: "craft",
  config: { costs: { days: 7, gold }, craft: { item: "Item.sword" } },
  label: `Craft ${id}`,
});

const planOf = (
  queue: QueuedOrder[],
  repeat: QueuedOrder | null = null,
): WeekPlan => ({ f1: { queue, repeat } });

const ids = (plan: WeekPlan, room = "f1") => ({
  queue: roomOf(plan, room).queue.map((o) => o.id),
  repeat: roomOf(plan, room).repeat?.id ?? null,
});

describe("readWeekPlan", () => {
  it("reads what was stored, the repeat kept as a list of one", () => {
    // Arrange
    const stored = { f1: { queue: [order("a")], repeat: [order("r")] } };

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(plan).toEqual(planOf([order("a")], order("r")));
    expect(dropped).toBe(0);
  });

  it("reads nothing stored as an empty plan", () => {
    expect(readWeekPlan(undefined)).toEqual({ plan: {}, dropped: 0 });
    expect(readWeekPlan("junk")).toEqual({ plan: {}, dropped: 0 });
  });

  it("drops what it can't read, and counts it", () => {
    // Arrange
    const stored = {
      f1: {
        queue: [
          order("a"),
          { ...order("b"), order: "maintain" },
          { ...order("c"), config: { costs: { days: -1, gold: 0 } } },
          { ...order("d"), id: "<script>" },
          { ...order("e"), label: 5 },
          { ...order("f"), activityId: "" },
          "junk",
        ],
        repeat: [{ ...order("r"), label: "x".repeat(500) }],
      },
      "bad key!": { queue: [order("z")], repeat: [] },
      f2: "junk",
    };

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(ids(plan)).toEqual({ queue: ["a"], repeat: null });
    expect(Object.keys(plan)).toEqual(["f1"]);
    expect(dropped).toBe(9);
  });

  it("keeps no more than a full queue", () => {
    const many = Array.from({ length: MAX_QUEUE + 3 }, (_, i) =>
      order(`o${String(i)}`),
    );

    const { plan, dropped } = readWeekPlan({ f1: { queue: many, repeat: [] } });

    expect(roomOf(plan, "f1").queue).toHaveLength(MAX_QUEUE);
    expect(dropped).toBe(3);
  });

  it("reads no more rooms than a bastion could have", () => {
    // Arrange: a forged flag with far too many rooms
    const stored = Object.fromEntries(
      Array.from({ length: MAX_ROOMS + 5 }, (_, i) => [
        `room${String(i)}`,
        { queue: [order("a")], repeat: [] },
      ]),
    );

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(Object.keys(plan)).toHaveLength(MAX_ROOMS);
    expect(dropped).toBe(5);
  });

  it("stores a room in the shape it reads", () => {
    const room = { queue: [order("a")], repeat: order("r") };

    expect(readWeekPlan({ f1: storedRoom(room) }).plan).toEqual({ f1: room });
    expect(storedRoom(EMPTY_ROOM)).toEqual({ queue: [], repeat: [] });
  });
});

describe("the queue rules", () => {
  it("adds orders at the end of a room's queue", () => {
    const plan = addOrder(addOrder({}, "f1", order("a")), "f1", order("b"));

    expect(ids(plan)).toEqual({ queue: ["a", "b"], repeat: null });
  });

  it("knows when a queue is full, and refuses to overfill it", () => {
    // Arrange
    const full = planOf(
      Array.from({ length: MAX_QUEUE }, (_, i) => order(`o${String(i)}`)),
    );

    // Act and assert
    expect(isFull(roomOf(full, "f1"))).toBe(true);
    expect(isFull(EMPTY_ROOM)).toBe(false);
    expect(() => addOrder(full, "f1", order("x"))).toThrow(RangeError);
  });

  it("removes an order from the queue or the repeat", () => {
    const plan = planOf([order("a"), order("b")], order("r"));

    expect(ids(removeOrder(plan, "f1", "a"))).toEqual({
      queue: ["b"],
      repeat: "r",
    });
    expect(ids(removeOrder(plan, "f1", "r"))).toEqual({
      queue: ["a", "b"],
      repeat: null,
    });
  });

  it("moves an order up and down, but not past either end", () => {
    const plan = planOf([order("a"), order("b"), order("c")]);

    expect(ids(moveOrder(plan, "f1", "c", -1)).queue).toEqual(["a", "c", "b"]);
    expect(ids(moveOrder(plan, "f1", "a", 1)).queue).toEqual(["b", "a", "c"]);
    expect(ids(moveOrder(plan, "f1", "a", -1)).queue).toEqual(["a", "b", "c"]);
    expect(ids(moveOrder(plan, "f1", "c", 1)).queue).toEqual(["a", "b", "c"]);
    expect(ids(moveOrder(plan, "f1", "zz", 1)).queue).toEqual(["a", "b", "c"]);
  });

  it("makes an order the repeat, sending the old repeat to the queue's end", () => {
    const plan = planOf([order("a"), order("b")], order("r"));

    const next = setRepeat(plan, "f1", "a", true);

    expect(ids(next)).toEqual({ queue: ["b", "r"], repeat: "a" });
  });

  it("stops a repeat by sending it to the queue's end", () => {
    const plan = planOf([order("a")], order("r"));

    expect(ids(setRepeat(plan, "f1", "r", false))).toEqual({
      queue: ["a", "r"],
      repeat: null,
    });
  });

  it("ignores repeat changes that change nothing", () => {
    const plan = planOf([order("a")], order("r"));

    expect(setRepeat(plan, "f1", "r", true)).toBe(plan);
    expect(setRepeat(plan, "f1", "a", false)).toBe(plan);
    expect(setRepeat(plan, "f1", "zz", true)).toBe(plan);
  });

  it("takes one-off orders first, in order, and then the repeat each week", () => {
    // Arrange
    const plan = planOf([order("a"), order("b")], order("r"));

    // Act
    const first = takeNext(plan, "f1");
    const second = first && takeNext(first.plan, "f1");
    const third = second && takeNext(second.plan, "f1");
    const fourth = third && takeNext(third.plan, "f1");

    // Assert
    expect([first, second, third, fourth].map((t) => t?.entry.id)).toEqual([
      "a",
      "b",
      "r",
      "r",
    ]);
    expect(fourth && ids(fourth.plan)).toEqual({ queue: [], repeat: "r" });
  });

  it("takes nothing from an empty room", () => {
    expect(takeNext({}, "f1")).toBeUndefined();
  });

  it("leaves other rooms alone", () => {
    const plan: WeekPlan = {
      f1: { queue: [order("a")], repeat: null },
      f2: { queue: [order("b")], repeat: null },
    };

    const next = removeOrder(plan, "f1", "a");

    expect(next.f2).toBe(plan.f2);
  });
});

describe("planCosts", () => {
  it("adds up the one-off orders and one week of repeats", () => {
    // Arrange
    const plan: WeekPlan = {
      f1: { queue: [order("a", 10), order("b", 15)], repeat: order("r", 5) },
      f2: { queue: [order("c", 20)], repeat: order("s", 7) },
    };

    // Act
    const costs = planCosts(plan);

    // Assert
    expect(costs).toEqual({
      oneOffs: 3,
      oneOffGp: 45,
      repeats: 2,
      repeatGp: 12,
    });
  });

  it("counts only the rooms asked for", () => {
    const plan: WeekPlan = {
      f1: { queue: [order("a", 10)], repeat: null },
      gone: { queue: [order("b", 99)], repeat: order("r", 99) },
    };

    expect(planCosts(plan, ["f1"])).toEqual({
      oneOffs: 1,
      oneOffGp: 10,
      repeats: 0,
      repeatGp: 0,
    });
  });
});

describe("a research note in the queue", () => {
  const research = (id: string, note: unknown): QueuedOrder =>
    ({
      ...order(id),
      order: "research",
      config: { costs: { days: 7, gold: 0 } },
      note,
    }) as QueuedOrder;

  it("keeps the note asked when the order was queued", () => {
    // Arrange
    const stored = {
      f1: { queue: [research("a", { kind: "lore", topic: "Vecna" })] },
    };

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(roomOf(plan, "f1").queue[0]?.note).toEqual({
      kind: "lore",
      topic: "Vecna",
    });
    expect(dropped).toBe(0);
  });

  it("drops a queued order whose note can't be read", () => {
    // Arrange
    const stored = { f1: { queue: [research("a", { kind: "lore" })] } };

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(roomOf(plan, "f1").queue).toEqual([]);
    expect(dropped).toBe(1);
  });

  it("reads an order queued without a note as before", () => {
    const { plan } = readWeekPlan({ f1: { queue: [order("a")] } });
    expect(roomOf(plan, "f1").queue[0]).toEqual(order("a"));
  });
});

describe("a recruit's choice in the queue (M4's leftovers)", () => {
  const recruit = (id: string, choice: unknown, name = "recruit") =>
    ({
      ...order(id),
      order: name,
      config: { costs: { days: 7, gold: 0 } },
      recruit: choice,
    }) as QueuedOrder;

  it("keeps the creature or troops chosen when the order was queued", () => {
    // Arrange
    const creature = {
      kind: "creature",
      sourceUuid: "Compendium.dnd5e.actors24.Actor.bear",
      name: "Brown Bear",
      size: "lg",
      cr: 1,
    };
    const stored = {
      f1: {
        queue: [
          recruit("a", creature),
          recruit("b", { kind: "soldiers", count: 300, mounted: false }),
        ],
      },
    };

    // Act
    const { plan, dropped } = readWeekPlan(stored);

    // Assert
    expect(roomOf(plan, "f1").queue.map((o) => o.recruit)).toEqual([
      creature,
      { kind: "soldiers", count: 300, mounted: false },
    ]);
    expect(dropped).toBe(0);
  });

  it("drops a choice that can't be read", () => {
    const stored = {
      f1: { queue: [recruit("a", { kind: "soldiers", count: 5000 })] },
    };
    const { plan, dropped } = readWeekPlan(stored);
    expect(roomOf(plan, "f1").queue).toEqual([]);
    expect(dropped).toBe(1);
  });

  it("drops a choice on an order that isn't a recruit", () => {
    const stored = {
      f1: { queue: [recruit("a", { kind: "lieutenant" }, "craft")] },
    };
    const { plan, dropped } = readWeekPlan(stored);
    expect(roomOf(plan, "f1").queue).toEqual([]);
    expect(dropped).toBe(1);
  });

  it("drops a guild's assignment, which the room holds instead", () => {
    const stored = {
      f1: { queue: [recruit("a", { kind: "guild", guild: "bakers" })] },
    };
    expect(readWeekPlan(stored).dropped).toBe(1);
  });

  it("keeps the choice when the recruit is made to repeat", () => {
    // Arrange
    const lieutenant = recruit("a", { kind: "lieutenant" });
    const { plan } = readWeekPlan({ f1: { queue: [lieutenant] } });

    // Act
    const repeating = setRepeat(plan, "f1", "a", true);

    // Assert
    expect(roomOf(repeating, "f1").repeat?.recruit).toEqual({
      kind: "lieutenant",
    });
  });

  it("reads a recruit queued without a choice as before", () => {
    const barrack = { ...order("a"), order: "recruit" };
    const { plan } = readWeekPlan({ f1: { queue: [barrack] } });
    expect(roomOf(plan, "f1").queue[0]).toEqual(barrack);
  });
});

describe("a Garden's Change in the queue (M6 part 4)", () => {
  const change = (id: string, garden: unknown): QueuedOrder =>
    ({
      ...order(id),
      order: "change",
      config: { costs: { days: 21, gold: 0 } },
      garden,
    }) as QueuedOrder;

  it("keeps the new type asked when the order was queued", () => {
    const stored = { f1: { queue: [change("a", { slot: 0, type: "herb" })] } };
    const { plan, dropped } = readWeekPlan(stored);
    expect(roomOf(plan, "f1").queue[0]?.garden).toEqual({
      slot: 0,
      type: "herb",
    });
    expect(dropped).toBe(0);
  });

  it("drops a queued Change whose type can't be read", () => {
    const stored = { f1: { queue: [change("a", { slot: 0, type: "roses" })] } };
    const { plan, dropped } = readWeekPlan(stored);
    expect(roomOf(plan, "f1").queue).toEqual([]);
    expect(dropped).toBe(1);
  });
});
