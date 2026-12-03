import { describe, expect, it } from "vitest";
import { readTurnDays } from "../../src/domain/turn-log-read.ts";
import { readTurnLog } from "../../src/domain/turn-log.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { turnLogChunk } from "../../src/foundry/turn-log-chunk.ts";
import {
  dayOpen,
  endDay,
  startDay,
} from "../../src/foundry/turn-days-write.ts";
import {
  endTurnLog,
  recording,
  startTurnLog,
  type TurnLogEnv,
} from "../../src/foundry/turn-log-write.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

type Listener = (...args: never[]) => unknown;

function hookBus() {
  const listeners = new Map<string, Listener[]>();
  return {
    on(hook: string, fn: Listener): number {
      listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
      return 1;
    },
    call(hook: string, ...args: unknown[]): void {
      for (const fn of listeners.get(hook) ?? [])
        (fn as (...a: unknown[]) => unknown)(...args);
    },
  };
}

const BATCH = "dnd5e.preCreateTimePassedMessage";

const CRAFTING = {
  progress: { value: 6, max: 7, order: "craft", paid: true },
  craft: { item: "Compendium.dnd5e.items.Item.sword", quantity: 2 },
};

const never = (): Promise<void> => new Promise(() => undefined);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function setup(system: Record<string, unknown> = CRAFTING) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(
    world,
    "smithy",
    system,
  );
  const bastion = await ensureStorage(world, character);
  const hooks = hookBus();
  const gm = memoryGmState();
  const env: TurnLogEnv = {
    port: world.port,
    gm,
    messages: () => [],
    journals: { get: () => undefined },
    hooks,
    serial: createSerializer(),
    onError: (error) => {
      throw error;
    },
    wait: () => Promise.resolve(),
  };
  return { world, character, facility, bastion, hooks, gm, env };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** What dnd5e and the module do at a midnight: the craft done, delivered. */
async function playDay(s: Setup, quantity = 2): Promise<void> {
  await s.facility.update({
    system: {
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null },
    },
  });
  const sword = s.bastion.items.find((i) => i.name === "Longsword");
  if (sword)
    await sword.update({
      system: { quantity: (sword.system.quantity as number) + quantity },
    });
  else
    s.bastion.addItem({
      name: "Longsword",
      type: "weapon",
      system: { quantity },
    });
  await s.bastion.update({
    system: { currency: { pp: 0, gp: 30, ep: 0, sp: 0, cp: 0 } },
  });
}

const daysOf = (bastion: FakeActor) =>
  readTurnDays(bastion.getFlag("immersive-bastions", "turnDays"));

const logOf = (bastion: FakeActor) =>
  readTurnLog(bastion.getFlag("immersive-bastions", "turnLog"));

describe("a day's capture", () => {
  it("records what a day finished in the days' record, and no turn", async () => {
    // Arrange
    const s = await setup();

    // Act
    await startDay(s.character, false, s.env);
    const during = dayOpen(s.character.uuid);
    await playDay(s);
    await endDay(s.character, s.env);

    // Assert
    expect(during).toBe(true);
    expect(dayOpen(s.character.uuid)).toBe(false);
    expect(daysOf(s.bastion)).toEqual({
      completed: [
        { facilityId: s.facility.id, name: "Smithy", order: "craft" },
      ],
      delivered: [{ name: "Longsword", quantity: 2 }],
      gold: { in: 30, out: 0 },
    });
    expect(logOf(s.bastion)).toEqual({});
  });

  it("adds a second day to the first", async () => {
    // Arrange
    const s = await setup();
    await startDay(s.character, false, s.env);
    await playDay(s);
    await endDay(s.character, s.env);
    await s.facility.update({ system: CRAFTING });

    // Act
    await startDay(s.character, false, s.env);
    await playDay(s, 1);
    await endDay(s.character, s.env);

    // Assert
    const days = daysOf(s.bastion);
    expect(days?.completed).toHaveLength(2);
    expect(days?.delivered).toEqual([{ name: "Longsword", quantity: 3 }]);
  });

  it("waits for dnd5e's batch when the day's updates are deferred", async () => {
    // Arrange
    const s = await setup();
    const env = { ...s.env, wait: never };
    await startDay(s.character, true, env);

    // Act: dnd5e writes the day's updates after every character's advance
    const done = endDay(s.character, env);
    await flush();
    await playDay(s);
    s.hooks.call(BATCH, { create: false });
    await done;

    // Assert
    expect(daysOf(s.bastion)?.completed).toHaveLength(1);
  });

  it("stops waiting for a batch that never comes", async () => {
    // Arrange
    const s = await setup();
    await startDay(s.character, true, s.env);
    await playDay(s);

    // Act: the wait's timer runs out at once here
    await endDay(s.character, s.env);

    // Assert
    expect(daysOf(s.bastion)?.completed).toHaveLength(1);
  });

  it("skips a character with no order under way", async () => {
    // Arrange
    const s = await setup({
      progress: { value: 0, max: null, order: "", paid: false },
    });

    // Act
    await startDay(s.character, false, s.env);

    // Assert
    expect(dayOpen(s.character.uuid)).toBe(false);
    await endDay(s.character, s.env);
    expect(daysOf(s.bastion)).toBeUndefined();
  });

  it("writes nothing for a day that did nothing", async () => {
    // Arrange
    const s = await setup();

    // Act: the order moves a day along, unfinished
    await startDay(s.character, false, s.env);
    await s.facility.update({ system: { progress: { value: 7 } } });
    await endDay(s.character, s.env);

    // Assert
    expect(s.bastion.getFlag("immersive-bastions", "turnDays")).toBeUndefined();
  });

  it("leaves a day to the turn's end being recorded", async () => {
    // Arrange
    const s = await setup();
    await startTurnLog(s.character, 0, s.env);

    // Act
    await startDay(s.character, false, s.env);

    // Assert
    expect(dayOpen(s.character.uuid)).toBe(false);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);
  });

  it("records nothing without a bastion", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "smithy", CRAFTING);
    const s = await setup();

    // Act
    await startDay(character, false, s.env);

    // Assert
    expect(dayOpen(character.uuid)).toBe(false);
  });

  it("is in the turn's entry when the turn's end follows the day", async () => {
    // Arrange
    const s = await setup();
    await startDay(s.character, false, s.env);
    await playDay(s);

    // Act: the turn's end starts while the day is still being written
    const day = endDay(s.character, s.env);
    const turn = startTurnLog(s.character, 0, s.env);
    await day;
    await turn;
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);

    // Assert
    const entry = logOf(s.bastion)["1"];
    expect(entry?.completed).toEqual([
      { facilityId: s.facility.id, name: "Smithy", order: "craft" },
    ]);
    expect(entry?.delivered).toEqual([{ name: "Longsword", quantity: 2 }]);
    expect(entry?.withDays).toBe(true);
    expect(s.bastion.getFlag("immersive-bastions", "turnDays")).toBeUndefined();
  });

  it("keeps a day's lines within the log's limits", async () => {
    // Arrange: 40 items with long names land during the day
    const s = await setup();
    await startDay(s.character, false, s.env);
    for (let i = 0; i < 40; i += 1)
      s.character.addItem({
        name: `${"x".repeat(200)} ${String(i)}`,
        type: "loot",
        system: { quantity: 1 },
      });

    // Act
    await endDay(s.character, s.env);

    // Assert
    const raw = s.bastion.getFlag("immersive-bastions", "turnDays") as {
      delivered: { name: string }[];
    };
    expect(raw.delivered).toHaveLength(30);
    expect(raw.delivered.every((d) => d.name.length <= 100)).toBe(true);
  });
});

describe("the turn log chunk's calls", () => {
  it("closes only what its start opened", async () => {
    // Arrange: a turn's end is being recorded; a day comes in meanwhile
    const s = await setup();
    await turnLogChunk.startTurnLog(s.character, 0, s.env);
    await turnLogChunk.startTurnLog(s.character, 1, s.env, {
      deferred: false,
    });

    // Act: the skipped day's end
    await turnLogChunk.endTurnLog(s.character, s.env, true);

    // Assert: the turn's capture is still open, and its own end closes it
    expect(recording(s.character.uuid)).toBe(true);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await turnLogChunk.endTurnLog(s.character, s.env);
    expect(recording(s.character.uuid)).toBe(false);
    expect(logOf(s.bastion)["1"]).toBeDefined();
  });

  it("closes a turn's end that started while a day was open", async () => {
    // Arrange
    const s = await setup();
    await turnLogChunk.startTurnLog(s.character, 1, s.env, {
      deferred: false,
    });
    await turnLogChunk.startTurnLog(s.character, 0, s.env);

    // Act
    await s.gm.update(s.bastion.id, { turn: 1 });
    await turnLogChunk.endTurnLog(s.character, s.env);
    await turnLogChunk.endTurnLog(s.character, s.env, true);

    // Assert
    expect(recording(s.character.uuid)).toBe(false);
    expect(dayOpen(s.character.uuid)).toBe(false);
    expect(logOf(s.bastion)["1"]).toBeDefined();
  });
});
