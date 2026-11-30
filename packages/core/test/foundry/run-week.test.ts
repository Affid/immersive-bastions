import { describe, expect, it, vi } from "vitest";
import type { QueuedOrder } from "../../src/domain/week-plan.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  playWeek,
  type WeekContext,
  type WeekDeps,
  type RunEvent,
} from "../../src/foundry/run-week.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

const order = (id: string, gold = 10): QueuedOrder => ({
  id,
  activityId: "craftOrder000000",
  order: "research",
  config: { costs: { days: 7, gold } },
  label: `Research ${id}`,
});

async function setup(calendar = false) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "library");
  await character.update({ "system.currency.gp": 100 });
  const bastion = await ensureStorage(world, character);
  const steps: string[] = [];
  facility.system.activities = new Map([
    [
      "craftOrder000000",
      {
        id: "craftOrder000000",
        type: "order",
        order: "research",
        use: async (usage: { costs: { days: number; gold: number } }) => {
          steps.push("issue");
          await facility.update({
            system: {
              progress: { value: 0, max: usage.costs.days, order: "research" },
            },
          });
          // As the module's payment hook does once the order is saved.
          await bastion.setFlag(M, "ledger.e1", {
            id: "e1",
            facilityId: facility.id,
            source: "order",
            order: "research",
            amountGp: usage.costs.gold,
            status: "paid",
            createdAt: 0,
          });
          return { ok: true };
        },
      },
    ],
  ]);
  const deps: WeekDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    onError: vi.fn(),
    rollEvent: vi.fn(() => Promise.resolve()),
    askGm: vi.fn(() => Promise.resolve({ ok: true as const })),
    gm: memoryGmState(),
    serial: createSerializer(),
    isGM: () => true,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
    ask: vi.fn(() => Promise.resolve("stop" as const)),
    settled: () => Promise.resolve(),
    calendar: () => calendar,
    advanceFacilities: vi.fn((_actor: unknown, options: object) => {
      steps.push(`advance ${JSON.stringify(options)}`);
      return Promise.resolve();
    }),
    advanceClock: vi.fn((seconds: number) => {
      steps.push(`clock ${String(seconds)}`);
      return Promise.resolve();
    }),
    recordTurn: vi.fn(() => {
      steps.push("record");
      return Promise.resolve();
    }),
    timePassage: vi.fn(() => {
      steps.push("await time passage");
      return Promise.resolve();
    }),
    waitUntil: vi.fn((test: () => boolean) => {
      steps.push(`deliveries ${test() ? "done" : "pending"}`);
      return Promise.resolve();
    }),
  };
  const events: RunEvent[] = [];
  const ctx: WeekContext = {
    owners: [{ character, availability: "present" }],
    moveClock: false,
    timePassed: false,
    takeEvents: () => new Map([[character.uuid, events.splice(0)]]),
  };
  const queue = (queued: QueuedOrder[]) =>
    character.setFlag(M, `weekPlan.${facility.id}`, {
      queue: queued,
      repeat: [],
    });
  return {
    world,
    character,
    facility,
    bastion,
    deps,
    ctx,
    steps,
    queue,
    events,
  };
}

describe("playWeek", () => {
  it("issues, advances the turn as dnd5e's, then waits for deliveries", async () => {
    // Arrange
    const { deps, ctx, steps, queue } = await setup();
    await queue([order("a")]);

    // Act
    await playWeek(1, ctx, deps);

    // Assert
    expect(steps).toEqual([
      "issue",
      `advance {"duration":7,"summary":false,"runWeek":true}`,
      "record",
      "deliveries done",
    ]);
  });

  it("moves the clock too when the GM asked for it", async () => {
    const { deps, ctx, steps } = await setup();

    await playWeek(1, { ...ctx, moveClock: true }, deps);

    expect(steps[0]).toBe(`clock ${String(7 * 86400)}`);
  });

  it("in calendar mode, moves the clock, waits for dnd5e's days, then ends the turn", async () => {
    const { deps, ctx, steps } = await setup(true);

    await playWeek(1, ctx, deps);

    expect(steps).toEqual([
      "await time passage",
      `clock ${String(7 * 86400)}`,
      "deliveries done",
      `advance {"duration":0,"summary":false,"runWeek":true}`,
      "record",
      "deliveries done",
    ]);
  });

  it("after a clock jump in manual mode, plays full weeks without moving the clock", async () => {
    // Arrange
    const { deps, ctx, steps, queue } = await setup();
    await queue([order("a")]);

    // Act
    await playWeek(1, { ...ctx, moveClock: true, timePassed: true }, deps);

    // Assert
    expect(steps).toEqual([
      "issue",
      `advance {"duration":7,"summary":false,"runWeek":true}`,
      "record",
      "deliveries done",
    ]);
  });

  it("after a clock jump in calendar mode, only ends the turn: no orders, no clock", async () => {
    // Arrange: dnd5e moved the rooms along with the clock already
    const { deps, ctx, steps, queue } = await setup(true);
    await queue([order("a")]);

    // Act
    const { records } = await playWeek(1, { ...ctx, timePassed: true }, deps);

    // Assert
    expect(steps).toEqual([
      `advance {"duration":0,"summary":false,"runWeek":true}`,
      "record",
      "deliveries done",
    ]);
    expect([...records.values()][0]?.issued).toEqual([]);
  });

  it("records what went out, what completes, what was paid, and the event", async () => {
    // Arrange: a 7-day order completes within the week it goes out
    const { deps, ctx, character, queue, events } = await setup();
    await queue([order("a", 25)]);
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      events.push(
        { kind: "all-is-well", held: false },
        { kind: "attack", held: true },
      );
      return Promise.resolve();
    });

    // Act
    const { records, stop } = await playWeek(2, ctx, deps);

    // Assert
    expect(stop).toBe(false);
    expect(records.get(character.uuid)).toEqual({
      week: 2,
      issued: [`${M}.run.issued {"room":"Smithy","label":"Research a"}`],
      completed: [
        `Smithy: ${M}.console.outcome.complete {"order":"DND5E.FACILITY.Orders.research.inf"}`,
      ],
      paidGp: 25,
      events: [
        `${M}.events.names.all-is-well`,
        // The owners read the summary: a held event isn't named.
        `${M}.events.held.inRun`,
      ],
      notes: [],
      played: true,
    });
  });

  it("counts a cost paid this week for an order issued in an earlier one", async () => {
    // Arrange: a cost deferred to completion, paid during this week's turn
    const { deps, ctx, character, bastion } = await setup();
    const entry = {
      id: "old",
      facilityId: "f",
      source: "order",
      order: "craft",
      amountGp: 40,
      status: "locked",
      createdAt: 0,
    };
    await bastion.setFlag(M, "ledger.old", entry);
    vi.mocked(deps.advanceFacilities).mockImplementation(async () => {
      await bastion.setFlag(M, "ledger.old", { ...entry, status: "paid" });
    });

    // Act
    const { records } = await playWeek(3, ctx, deps);

    // Assert
    expect(records.get(character.uuid)?.paidGp).toBe(40);
  });

  it("leaves no stray rejection when the clock fails in calendar mode", async () => {
    // Arrange: the time passage would time out later; the clock fails now
    const { deps, ctx } = await setup(true);
    const stray: unknown[] = [];
    const onStray = (reason: unknown) => stray.push(reason);
    // Node's process, typed narrowly: this package doesn't load Node's types.
    const node = (
      globalThis as unknown as {
        process: {
          on(event: string, fn: (reason: unknown) => void): void;
          off(event: string, fn: (reason: unknown) => void): void;
        };
      }
    ).process;
    node.on("unhandledRejection", onStray);
    // Plain functions: a vitest mock would handle the promise itself.
    const failing: WeekDeps = {
      ...deps,
      timePassage: () =>
        new Promise<void>((_resolve, reject) => {
          setTimeout(() => {
            reject(new Error("timed out"));
          }, 5);
        }),
      advanceClock: () => Promise.reject(new Error("clock")),
    };

    // Act
    await expect(playWeek(1, ctx, failing)).rejects.toThrow("clock");
    await new Promise((resolve) => setTimeout(resolve, 20));
    node.off("unhandledRejection", onStray);

    // Assert
    expect(stray).toEqual([]);
  });

  it("notes a coming neglect warning", async () => {
    // Arrange: out of commission for a level 3 owner's second idle turn
    const { deps, ctx, character, bastion } = await setup();
    character.system.details = { level: 3 };
    await deps.gm.update(bastion.id, { outOfCommission: true, idleTurns: 0 });

    // Act
    const { records } = await playWeek(
      1,
      { ...ctx, owners: [{ character, availability: "out" }] },
      deps,
    );

    // Assert
    expect(records.get(character.uuid)?.notes).toEqual([
      `${M}.console.neglect.warn`,
    ]);
  });

  it("stops before the turn when the GM stops at an order", async () => {
    // Arrange
    const { deps, ctx, character, queue, steps } = await setup();
    await character.update({ "system.currency.gp": 0 });
    await queue([order("a", 50)]);

    // Act
    const { records, stop } = await playWeek(4, ctx, deps);

    // Assert
    expect(stop).toBe(true);
    expect(steps).toEqual([]);
    expect(records.get(character.uuid)).toMatchObject({
      week: 4,
      played: false,
    });
  });
});
