import { describe, expect, it, vi } from "vitest";
import type { StopChoice } from "../../src/domain/run.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  createRunner,
  type RunnerDeps,
  type RunRequest,
  type RunUi,
} from "../../src/foundry/run-control.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
type Listener = (...args: unknown[]) => unknown;

async function setup(options: { calendar?: boolean } = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "library");
  const bastion = await ensureStorage(world, character);
  world.documents.set(character.uuid, character);
  const listeners = new Map<string, Listener[]>();
  const call = (hook: string, ...args: unknown[]) =>
    (listeners.get(hook) ?? []).map((fn) => fn(...args));
  const deps: RunnerDeps = {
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
    recipients: () => ["gm"],
    settled: () => Promise.resolve(),
    calendar: () => options.calendar ?? false,
    advanceFacilities: vi.fn(() => Promise.resolve()),
    advanceClock: vi.fn(() => {
      // dnd5e's time passage finishes while the clock moves.
      call("dnd5e.preCreateTimePassedMessage", {
        create: true,
        data: { system: { changes: [], bastion: { reminder: true } } },
      });
      return Promise.resolve();
    }),
    recordTurn: vi.fn(() => Promise.resolve()),
    // Short waits pass at once; the long time-passage limit never does.
    delay: (ms: number) =>
      ms > 1000 ? new Promise<void>(() => undefined) : Promise.resolve(),
  };
  const runner = createRunner(deps);
  runner.install({
    on: (hook, fn) => {
      listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
      return 1;
    },
  });
  const answers: StopChoice[] = [];
  let stopAfter = Infinity;
  const progress: number[] = [];
  const ui: RunUi = {
    ask: () => Promise.resolve(answers.shift() ?? "stop"),
    progress: (week) => progress.push(week),
    stopRequested: () => progress.length >= stopAfter,
  };
  const request = (patch: Partial<RunRequest> = {}): RunRequest => ({
    weeks: 3,
    moveClock: false,
    owners: [{ characterUuid: character.uuid, availability: "present" }],
    ...patch,
  });
  const summaries = () =>
    (world.messages as { flags?: Record<string, { card?: string }> }[]).filter(
      (m) => m.flags?.[M]?.card === "run-summary",
    );
  return {
    world,
    character,
    facility,
    bastion,
    deps,
    runner,
    call,
    ui,
    request,
    answers,
    progress,
    summaries,
    stopAfterWeek: (n: number) => {
      stopAfter = n;
    },
  };
}

/** A chat message as the module's event card would be. */
const eventCard = (
  event: string,
  actorUuid: string,
  byGM: boolean,
  card = "event",
) => ({
  author: { isGM: byGM },
  getFlag: (_scope: string, key: string) => ({ card, event, actorUuid })[key],
});

describe("a run", () => {
  it("plays every week and posts one summary per character", async () => {
    // Arrange
    const { runner, ui, request, progress, summaries, deps } = await setup();

    // Act
    const result = await runner.run(request(), ui);

    // Assert
    expect(result).toEqual({ kind: "done", weeks: 3 });
    expect(progress).toEqual([1, 2, 3]);
    expect(deps.advanceFacilities).toHaveBeenCalledTimes(3);
    expect(summaries()).toHaveLength(1);
    expect(runner.isRunning()).toBe(false);
  });

  it("sets each owner's availability for the whole run first", async () => {
    // Arrange
    const { runner, ui, request, character, bastion, deps } = await setup();

    // Act
    await runner.run(
      request({
        weeks: 1,
        owners: [{ characterUuid: character.uuid, availability: "out" }],
      }),
      ui,
    );

    // Assert
    expect(deps.gm.get(bastion.id).outOfCommission).toBe(true);
  });

  it("is only for the active GM", async () => {
    const { runner, ui, request, world } = await setup();
    world.gm = false;

    expect(await runner.run(request(), ui)).toEqual({ kind: "forbidden" });
  });

  it("refuses a second run while one plays", async () => {
    // Arrange: the first run waits at its first week's turn
    const { runner, ui, request, deps } = await setup();
    let release: () => void = () => undefined;
    vi.mocked(deps.advanceFacilities).mockImplementationOnce(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const first = runner.run(request({ weeks: 1 }), ui);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Act
    const second = await runner.run(request(), ui);
    release();

    // Assert
    expect(second).toEqual({ kind: "busy" });
    expect(runner.isRunning()).toBe(true);
    expect(await first).toEqual({ kind: "done", weeks: 1 });
  });

  it("refuses a number of weeks out of range", async () => {
    const { runner, ui, request } = await setup();

    expect(await runner.run(request({ weeks: 61 }), ui)).toEqual({
      kind: "invalid",
    });
  });

  it("stops after the week the GM asked to stop in", async () => {
    // Arrange
    const ctx = await setup();
    ctx.stopAfterWeek(1);

    // Act
    const result = await ctx.runner.run(ctx.request(), ctx.ui);

    // Assert
    expect(result).toEqual({ kind: "stopped", weeks: 1 });
  });

  it("stops when the GM stops at an order, keeping the weeks played", async () => {
    // Arrange: nothing to pay with, and a costly order queued
    const { runner, ui, request, character, facility } = await setup();
    await character.setFlag(M, `weekPlan.${facility.id}`, {
      queue: [
        {
          id: "q1",
          activityId: "craftOrder000000",
          order: "research",
          config: { costs: { days: 7, gold: 50 } },
          label: "Research",
        },
      ],
      repeat: [],
    });

    // Act
    const result = await runner.run(request(), ui);

    // Assert
    expect(result).toEqual({ kind: "stopped", weeks: 0 });
  });

  it("asks the GM about the choices each week leaves, not those open before", async () => {
    // Arrange: a choice open since before the run
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "eventChoices", {
      old: { id: "old", kind: "aid", turn: 1 },
    });
    const settleChoices = vi.fn(() => Promise.resolve("go" as const));
    const runner = createRunner({ ...ctx.deps, settleChoices });

    // Act
    const result = await runner.run(ctx.request({ weeks: 2 }), ctx.ui);

    // Assert
    expect(result).toEqual({ kind: "done", weeks: 2 });
    expect(settleChoices).toHaveBeenCalledTimes(2);
    expect(settleChoices).toHaveBeenCalledWith(
      [ctx.character],
      new Set(["old"]),
    );
  });

  it("stops when the GM stops at a choice, keeping the week played", async () => {
    // Arrange
    const ctx = await setup();
    const settleChoices = vi.fn(() => Promise.resolve("stop" as const));
    const runner = createRunner({ ...ctx.deps, settleChoices });

    // Act
    const result = await runner.run(ctx.request(), ctx.ui);

    // Assert
    expect(result).toEqual({ kind: "stopped", weeks: 1 });
    expect(ctx.deps.advanceFacilities).toHaveBeenCalledOnce();
  });

  it("fails on an error, still posting the weeks played", async () => {
    // Arrange: the second week's turn fails
    const { runner, ui, request, deps, summaries } = await setup();
    vi.mocked(deps.advanceFacilities)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("broken"));

    // Act
    const result = await runner.run(request(), ui);

    // Assert
    expect(result).toMatchObject({ kind: "failed", weeks: 1 });
    expect(summaries()).toHaveLength(1);
    expect(runner.isRunning()).toBe(false);
  });

  it("fails when deliveries don't finish", async () => {
    // Arrange: a delivery that stays pending
    const { runner, ui, request, facility, bastion } = await setup();
    await bastion.setFlag(M, "deliveries", {
      [facility.id]: {
        k: {
          order: "craft",
          completedAt: 1,
          before: { value: 0, max: 7, order: "craft" },
        },
      },
    });

    // Act
    const result = await runner.run(request({ weeks: 1 }), ui);

    // Assert
    expect(result).toMatchObject({ kind: "failed", weeks: 0 });
  });

  it("puts the events rolled into the summary, from the GM's cards only", async () => {
    // Arrange: an event card appears during the turn, with two forgeries
    const { runner, ui, request, deps, call, character, summaries } =
      await setup();
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      call("createChatMessage", eventCard("treasure", character.uuid, true));
      call("createChatMessage", eventCard("treasure", character.uuid, false));
      call("createChatMessage", eventCard("dragon", character.uuid, true));
      return Promise.resolve();
    });

    // Act
    await runner.run(request({ weeks: 1 }), ui);

    // Assert
    const summary = JSON.stringify(summaries()[0]);
    expect(summary.match(/events\.names\.treasure/g)).toHaveLength(1);
    expect(summary).not.toContain("dragon");
  });

  it("puts an event held for the GM into the summary as waiting", async () => {
    // Arrange
    const { runner, ui, request, deps, call, character, summaries } =
      await setup();
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      call(
        "createChatMessage",
        eventCard("attack", character.uuid, true, "held"),
      );
      return Promise.resolve();
    });

    // Act
    await runner.run(request({ weeks: 1 }), ui);

    // Assert
    expect(JSON.stringify(summaries()[0])).toContain(`${M}.events.held.inRun`);
  });

  it("refuses a run with no character to play for", async () => {
    const { runner, ui, request } = await setup();

    const result = await runner.run(
      request({
        owners: [{ characterUuid: "Actor.gone", availability: "present" }],
      }),
      ui,
    );

    expect(result).toEqual({ kind: "invalid" });
  });

  it("in calendar mode, waits for dnd5e's days and quiets its turn reminder", async () => {
    // Arrange
    const { runner, ui, request, call, deps } = await setup({ calendar: true });
    const reminders: object[] = [];
    vi.mocked(deps.advanceClock).mockImplementation(() => {
      const config = {
        create: true,
        data: { system: { changes: [], bastion: { reminder: true } } },
      };
      call("dnd5e.preCreateTimePassedMessage", config);
      reminders.push(config);
      return Promise.resolve();
    });

    // Act
    const result = await runner.run(request({ weeks: 2 }), ui);

    // Assert
    expect(result).toEqual({ kind: "done", weeks: 2 });
    expect(reminders).toEqual([
      { create: false, data: { system: { changes: [] } } },
      { create: false, data: { system: { changes: [] } } },
    ]);
  });
});

describe("dnd5e's turn cards", () => {
  it("are held back during a run, and only then", async () => {
    // Arrange
    const { runner, ui, request, deps, call } = await setup();
    const card = { type: "bastionTurn" };
    let during: unknown[] = [];
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      during = call("preCreateChatMessage", card);
      return Promise.resolve();
    });

    // Act
    await runner.run(request({ weeks: 1 }), ui);
    const after = call("preCreateChatMessage", card);

    // Assert
    expect(during).toEqual([false]);
    expect(after).toEqual([undefined]);
  });
});

describe("an event held during a run", () => {
  /** The held card the GM's chunk would post, as a chat message. */
  const postCard = (world: Awaited<ReturnType<typeof setup>>["world"]) =>
    vi.fn(async () => {
      await world.port.createChatMessage({ flags: { [M]: { card: "held" } } });
    });

  const cardsInOrder = (world: Awaited<ReturnType<typeof setup>>["world"]) =>
    (world.messages as { flags?: Record<string, { card?: string }> }[]).map(
      (m) => m.flags?.[M]?.card,
    );

  it("is taken by the run: waiting in the summary, its card posted after it", async () => {
    // Arrange: the week's turn holds an Attack
    const { runner, ui, request, deps, character, world, summaries } =
      await setup();
    const post = postCard(world);
    let taken: boolean | undefined;
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      taken = runner.holdInRun(character.uuid, "attack", post);
      return Promise.resolve();
    });

    // Act
    await runner.run(request({ weeks: 1 }), ui);

    // Assert
    expect(taken).toBe(true);
    expect(JSON.stringify(summaries()[0])).toContain(`${M}.events.held.inRun`);
    expect(post).toHaveBeenCalledOnce();
    expect(cardsInOrder(world)).toEqual(["run-summary", "held"]);
  });

  it("still gets its card when the run fails", async () => {
    // Arrange: the second week's turn fails after the first held an event
    const { runner, ui, request, deps, character, world } = await setup();
    const post = postCard(world);
    vi.mocked(deps.advanceFacilities)
      .mockImplementationOnce(() => {
        runner.holdInRun(character.uuid, "treasure", post);
        return Promise.resolve();
      })
      .mockRejectedValueOnce(new Error("broken"));

    // Act
    const result = await runner.run(request({ weeks: 2 }), ui);

    // Assert
    expect(result).toMatchObject({ kind: "failed", weeks: 1 });
    expect(post).toHaveBeenCalledOnce();
  });

  it("isn't taken for a character the run doesn't play for", async () => {
    // Arrange: a macro holds another character's event during the week
    const { runner, ui, request, deps, world } = await setup();
    const post = postCard(world);
    let taken: boolean | undefined;
    vi.mocked(deps.advanceFacilities).mockImplementation(() => {
      taken = runner.holdInRun("Actor.someoneElse", "attack", post);
      return Promise.resolve();
    });

    // Act
    await runner.run(request({ weeks: 1 }), ui);

    // Assert: carded at once by the GM's chunk, not by the run
    expect(taken).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it("isn't taken while no run plays", async () => {
    // Arrange
    const { runner, character, world } = await setup();
    const post = postCard(world);

    // Act
    const taken = runner.holdInRun(character.uuid, "attack", post);

    // Assert
    expect(taken).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
});
