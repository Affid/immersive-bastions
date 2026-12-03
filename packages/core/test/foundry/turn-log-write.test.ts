import { describe, expect, it } from "vitest";
import { readTurnLog } from "../../src/domain/turn-log.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { setPending } from "../../src/foundry/room-store.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  endTurnLog,
  recording,
  startTurnLog,
  type TurnLogEnv,
} from "../../src/foundry/turn-log-write.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeWorld,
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

const CRAFTING = {
  progress: { value: 6, max: 7, order: "craft", paid: true },
  craft: { item: "Compendium.dnd5e.items.Item.sword", quantity: 2 },
};

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(
    world,
    "smithy",
    CRAFTING,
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

/** What dnd5e and the module do in a turn: the craft done and delivered. */
async function playTurn(
  s: Awaited<ReturnType<typeof setup>>,
  turn = 1,
): Promise<void> {
  await s.facility.update({
    system: {
      progress: { value: 0, max: null, order: "", paid: false },
      craft: { item: null },
    },
  });
  s.bastion.addItem({
    name: "Longsword",
    type: "weapon",
    system: { quantity: 2 },
  });
  await s.bastion.update({
    system: { currency: { pp: 0, gp: 30, ep: 0, sp: 0, cp: 0 } },
  });
  await s.gm.update(s.bastion.id, { turn });
}

function logOf(bastion: FakeActor) {
  return readTurnLog(bastion.getFlag("immersive-bastions", "turnLog"));
}

describe("the turn log", () => {
  it("writes the turn's summary and undo record", async () => {
    // Arrange
    const s = await setup();

    // Act
    await startTurnLog(s.character, 7, s.env);
    const during = recording(s.character.uuid);
    await playTurn(s);
    await endTurnLog(s.character, s.env);

    // Assert
    const entry = logOf(s.bastion)["1"];
    expect(during).toBe(true);
    expect(recording(s.character.uuid)).toBe(false);
    expect(entry?.completed).toEqual([
      { facilityId: s.facility.id, name: "Smithy", order: "craft" },
    ]);
    expect(entry?.delivered).toEqual([{ name: "Longsword", quantity: 2 }]);
    expect(entry?.gold).toEqual({ in: 30, out: 0 });
    expect(entry?.days).toBe(7);
    const paths = entry?.undo?.fields.map((f) => `${f.doc} ${f.path}`) ?? [];
    expect(paths).toContain(`facility:${s.facility.id} system.progress.value`);
    expect(paths).toContain("gm turn");
    expect(entry?.undo?.made).toHaveLength(1);
  });

  it("reads the facility from its stored data, not prepared values", async () => {
    // Arrange
    const s = await setup();
    const stored = s.facility.toObject();
    s.facility.toObject = () => structuredClone(stored);

    // Act
    await startTurnLog(s.character, 7, s.env);
    // dnd5e derives "repair" for a shut room; the stored order is unchanged.
    s.facility.system = {
      ...s.facility.system,
      progress: { value: 6, max: 7, order: "repair", paid: true },
    };
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);

    // Assert
    const fields = logOf(s.bastion)["1"]?.undo?.fields ?? [];
    expect(fields.some((f) => f.doc.startsWith("facility"))).toBe(false);
  });

  it("names the turn's Bastion Event from its card", async () => {
    // Arrange
    const s = await setup();
    const card = (event: string, isGM = true) =>
      ({
        author: { isGM },
        getFlag: (_scope: string, key: string) =>
          ({ card: "event", event, actorUuid: s.character.uuid })[key],
      }) as unknown as ChatMessageDocument;

    // Act
    await startTurnLog(s.character, 7, s.env);
    s.hooks.call("createChatMessage", card("treasure"));
    s.hooks.call("createChatMessage", card("attack"));
    // A player's forged card counts for nothing.
    s.hooks.call("createChatMessage", card("treasure", false));
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);

    // Assert
    expect(logOf(s.bastion)["1"]?.event).toBe("attack");
  });

  it("names an event rolled at Maintain, before the turn's end", async () => {
    // Arrange: rolled at the GM's turn count 0, the turn under way.
    const s = await setup();
    const card = (event: string, turn: number, isGM = true) =>
      ({
        author: { isGM },
        getFlag: (_scope: string, key: string) =>
          ({ card: "event", event, turn, actorUuid: s.character.uuid })[key],
      }) as unknown as ChatMessageDocument;
    const cards = [
      card("treasure", 0),
      card("attack", 5),
      card("refugees", 0, false),
    ];
    const env = { ...s.env, messages: () => cards };
    await s.gm.update(s.bastion.id, { rolledFor: 0 });

    // Act
    await startTurnLog(s.character, 7, env);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, env);

    // Assert
    expect(logOf(s.bastion)["1"]?.event).toBe("treasure");
  });

  it("looks for no earlier card when this turn's event wasn't rolled", async () => {
    // Arrange
    const s = await setup();
    const card = {
      author: { isGM: true },
      getFlag: (_scope: string, key: string) =>
        ({
          card: "event",
          event: "treasure",
          turn: 0,
          actorUuid: s.character.uuid,
        })[key],
    } as unknown as ChatMessageDocument;
    const env = { ...s.env, messages: () => [card] };

    // Act
    await startTurnLog(s.character, 7, env);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, env);

    // Assert
    expect(logOf(s.bastion)["1"]?.event).toBeUndefined();
  });

  it("keeps no undo record when deliveries never finish", async () => {
    // Arrange
    const s = await setup();
    await startTurnLog(s.character, 7, s.env);
    await setPending(s.bastion, s.facility.id, {
      key: "k",
      order: "craft",
      items: [],
      gold: 0,
      completedAt: 1,
      before: { value: 6, max: 7, order: "craft" },
      confirmed: false,
      delivered: 0,
    });
    await s.gm.update(s.bastion.id, { turn: 1 });

    // Act
    await endTurnLog(s.character, s.env);

    // Assert
    const entry = logOf(s.bastion)["1"];
    expect(entry?.undo).toBeUndefined();
    expect(entry?.noUndo).toBe("late");
  });

  it("keeps the undo record on the newest entry only", async () => {
    // Arrange
    const s = await setup();
    await startTurnLog(s.character, 7, s.env);
    await playTurn(s, 1);
    await endTurnLog(s.character, s.env);

    // Act
    await startTurnLog(s.character, 7, s.env);
    await s.gm.update(s.bastion.id, { turn: 2 });
    await endTurnLog(s.character, s.env);

    // Assert
    const log = logOf(s.bastion);
    expect(log["1"]?.undo).toBeUndefined();
    expect(log["2"]?.undo).toBeDefined();
  });

  it("records nothing without a bastion, and a repeat start changes nothing", async () => {
    // Arrange
    const world: FakeWorld = fakeWorld();
    const { character } = characterWithFacility(world);
    const s = await setup();

    // Act
    await startTurnLog(character, 7, s.env);
    await startTurnLog(s.character, 7, s.env);
    await playTurn(s);
    await startTurnLog(s.character, 7, s.env);
    await endTurnLog(s.character, s.env);
    await endTurnLog(character, s.env);

    // Assert
    expect(recording(character.uuid)).toBe(false);
    expect(logOf(s.bastion)["1"]?.undo?.made).toHaveLength(1);
  });

  it("records nothing for an advance that counted no turn", async () => {
    // Arrange
    const s = await setup();

    // Act: the advance failed before the turn's end
    await startTurnLog(s.character, 7, s.env);
    await endTurnLog(s.character, s.env);

    // Assert
    expect(logOf(s.bastion)).toEqual({});
  });

  it("keeps no undo record that wouldn't read back", async () => {
    // Arrange
    const s = await setup();

    // Act: the turn left a key the undo may not write
    await startTurnLog(s.character, 7, s.env);
    await s.bastion.setFlag("immersive-bastions", "odd key", 1);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);

    // Assert
    expect(logOf(s.bastion)["1"]?.noUndo).toBe("unreadable");
  });

  it("puts the days' lines first in a calendar turn's entry and takes their record", async () => {
    // Arrange: two days finished a harvest and delivered a sword
    const s = await setup();
    const record = {
      completed: [{ facilityId: "garden1", name: "Garden", order: "harvest" }],
      delivered: [{ name: "Longsword", quantity: 1 }],
      gold: { in: 10, out: 0 },
    };
    await s.bastion.setFlag("immersive-bastions", "turnDays", record);

    // Act: the turn's end, with no days of its own
    await startTurnLog(s.character, 0, s.env);
    await playTurn(s);
    await endTurnLog(s.character, s.env);

    // Assert
    const entry = logOf(s.bastion)["1"];
    expect(entry?.completed).toEqual([
      { facilityId: "garden1", name: "Garden", order: "harvest" },
      { facilityId: s.facility.id, name: "Smithy", order: "craft" },
    ]);
    expect(entry?.delivered).toEqual([{ name: "Longsword", quantity: 3 }]);
    expect(entry?.gold).toEqual({ in: 40, out: 0 });
    expect(entry?.withDays).toBe(true);
    expect(s.bastion.getFlag("immersive-bastions", "turnDays")).toBeUndefined();
    // The undo puts the record back.
    expect(entry?.undo?.fields).toContainEqual({
      doc: "bastion",
      path: "flags.immersive-bastions.turnDays",
      before: record,
    });
  });

  it("marks only a turn's end that moved no days", async () => {
    // Arrange
    const s = await setup();

    // Act
    await startTurnLog(s.character, 7, s.env);
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);
    await startTurnLog(s.character, 0, s.env);
    await s.gm.update(s.bastion.id, { turn: 2 });
    await endTurnLog(s.character, s.env);

    // Assert
    const log = logOf(s.bastion);
    expect(log["1"]?.withDays).toBeUndefined();
    expect(log["2"]?.withDays).toBe(true);
    expect(log["2"]?.undo?.fields).toEqual([
      { doc: "gm", path: "turn", before: 1, after: 2 },
    ]);
  });

  it("starts the next turn once the entry before it is written", async () => {
    // Arrange
    const s = await setup();
    await startTurnLog(s.character, 7, s.env);
    await s.gm.update(s.bastion.id, { turn: 1 });

    // Act: a run's next week starts while week one is still being written
    const first = endTurnLog(s.character, s.env);
    const next = startTurnLog(s.character, 7, s.env);
    await first;
    await next;
    await s.gm.update(s.bastion.id, { turn: 2 });
    await endTurnLog(s.character, s.env);

    // Assert
    const log = logOf(s.bastion);
    expect(log["1"]).toBeDefined();
    expect(log["2"]?.undo?.fields).toEqual([
      { doc: "gm", path: "turn", before: 1, after: 2 },
    ]);
  });
});
