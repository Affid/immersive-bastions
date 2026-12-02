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
    startTurnLog(s.character, 7, s.env);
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
    startTurnLog(s.character, 7, s.env);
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
    const card = (event: string) =>
      ({
        getFlag: (_scope: string, key: string) =>
          ({ card: "event", event, actorUuid: s.character.uuid })[key],
      }) as unknown as ChatMessageDocument;

    // Act
    startTurnLog(s.character, 7, s.env);
    s.hooks.call("createChatMessage", card("treasure"));
    s.hooks.call("createChatMessage", card("attack"));
    await s.gm.update(s.bastion.id, { turn: 1 });
    await endTurnLog(s.character, s.env);

    // Assert
    expect(logOf(s.bastion)["1"]?.event).toBe("attack");
  });

  it("keeps no undo record when deliveries never finish", async () => {
    // Arrange
    const s = await setup();
    startTurnLog(s.character, 7, s.env);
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
    startTurnLog(s.character, 7, s.env);
    await playTurn(s, 1);
    await endTurnLog(s.character, s.env);

    // Act
    startTurnLog(s.character, 7, s.env);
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
    startTurnLog(character, 7, s.env);
    startTurnLog(s.character, 7, s.env);
    await playTurn(s);
    startTurnLog(s.character, 7, s.env);
    await endTurnLog(s.character, s.env);
    await endTurnLog(character, s.env);

    // Assert
    expect(recording(character.uuid)).toBe(false);
    expect(logOf(s.bastion)["1"]?.undo?.made).toHaveLength(1);
  });
});
