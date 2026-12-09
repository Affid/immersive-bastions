import { describe, expect, it, vi } from "vitest";
import { readTurnLog } from "../../src/domain/turn-log.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { endTurnLog, startTurnLog } from "../../src/foundry/turn-log-write.ts";
import {
  lineText,
  previewUndo,
  revertTurn,
  undoable,
  type UndoEnv,
} from "../../src/foundry/turn-undo-run.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  stubNumberFormat,
  type FakeActor,
} from "../fakes.ts";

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
  const rope = bastion.addItem({
    name: "Rope",
    type: "loot",
    system: { quantity: 1 },
  });
  const gm = memoryGmState();
  await gm.update(bastion.id, { turn: 3 });
  let running = false;
  const env: UndoEnv = {
    port: world.port,
    gm,
    messages: () => [],
    journals: { get: () => undefined },
    isRunning: () => running,
    recipients: () => ["player1", "gm1"],
    forget: vi.fn(),
    onError: vi.fn(),
  };
  const setRunning = (value: boolean) => {
    running = value;
  };
  return { world, character, facility, bastion, rope, gm, env, setRunning };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** A logged turn: the craft done, a sword delivered, rope stacked, gold in. */
async function loggedTurn(s: Setup): Promise<void> {
  const logEnv = {
    ...s.env,
    hooks: { on: () => 1 },
    serial: createSerializer(),
    wait: () => Promise.resolve(),
  };
  await startTurnLog(s.character, 7, logEnv);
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
  await s.rope.update({ system: { quantity: 3 } });
  await s.bastion.update({
    system: { currency: { pp: 0, gp: 30, ep: 0, sp: 0, cp: 0 } },
  });
  await s.gm.update(s.bastion.id, { turn: 4 });
  await endTurnLog(s.character, logEnv);
}

const logOf = (bastion: FakeActor) =>
  readTurnLog(bastion.getFlag("immersive-bastions", "turnLog"));

describe("lineText", () => {
  it("writes the gold moved with thousands separators", () => {
    // Arrange
    stubNumberFormat();
    const line = {
      icon: "coins" as const,
      key: "purseOut",
      data: { gold: "2000" },
    };

    // Act
    const text = lineText(line, "line", { port: fakeWorld().port });
    vi.unstubAllGlobals();

    // Assert
    expect(text).toBe(
      'immersive-bastions.revert.line.purseOut {"gold":"2,000"}',
    );
  });
});

describe("undoing the last bastion turn", () => {
  it("puts the bastion back and tells the owners", async () => {
    // Arrange
    const s = await setup();
    await loggedTurn(s);

    // Act
    const answer = await revertTurn(s.character, { turn: 4 }, s.env);

    // Assert
    expect(answer).toEqual({
      ok: true,
      value: { result: "reverted", turn: 4 },
    });
    expect(s.env.forget).toHaveBeenCalledWith(s.character.uuid);
    expect(s.facility.system.progress).toEqual({
      value: 6,
      max: 7,
      order: "craft",
      paid: true,
    });
    expect(s.facility.system.craft).toMatchObject({
      item: "Compendium.dnd5e.items.Item.sword",
    });
    expect(s.bastion.items.filter((i) => i.name === "Longsword")).toEqual([]);
    expect(s.rope.system.quantity).toBe(1);
    expect(s.bastion.system.currency).toMatchObject({ gp: 0 });
    expect(s.gm.get(s.bastion.id).turn).toBe(3);
    expect(logOf(s.bastion)["4"]).toBeUndefined();
    const card = s.world.messages.at(-1) as {
      content: string;
      whisper: string[];
    };
    expect(card.content).toContain("immersive-bastions.revert.done");
    expect(card.whisper).toEqual(["player1", "gm1"]);
  });

  it("previews what will be undone and says it can be", async () => {
    // Arrange
    const s = await setup();
    await loggedTurn(s);

    // Act
    const [preview] = previewUndo([s.character], s.env);

    // Assert
    expect(undoable([s.character], s.env)).toBe(true);
    expect(preview).toMatchObject({
      uuid: s.character.uuid,
      turn: 4,
      days: 7,
      state: "ready",
    });
    expect(preview?.lines.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("immersive-bastions.revert.line.order"),
        expect.stringContaining("immersive-bastions.revert.line.stored"),
        expect.stringContaining("immersive-bastions.revert.line.purseOut"),
      ]),
    );
    expect(preview?.blockers).toEqual([]);
  });

  it("changes nothing when something the turn made is gone", async () => {
    // Arrange
    const s = await setup();
    await loggedTurn(s);
    await s.bastion.items.find((i) => i.name === "Longsword")?.delete();

    // Act
    const answer = await revertTurn(s.character, {}, s.env);
    const [preview] = previewUndo([s.character], s.env);

    // Assert
    expect(answer).toMatchObject({ ok: true, value: { result: "changed" } });
    expect(s.facility.system.progress).toMatchObject({ value: 0, order: "" });
    expect(s.gm.get(s.bastion.id).turn).toBe(4);
    expect(preview?.state).toBe("blocked");
    expect(preview?.blockers[0]?.text).toContain("block.itemGone");
  });

  it("refuses an old preview's turn, a run, and a turn with no record", async () => {
    // Arrange
    const s = await setup();
    const none = await revertTurn(s.character, {}, s.env);
    await loggedTurn(s);

    // Act
    const stale = await revertTurn(s.character, { turn: 3 }, s.env);
    const bad = await revertTurn(s.character, { turn: "x" }, s.env);
    s.setRunning(true);
    const busy = await revertTurn(s.character, { turn: 4 }, s.env);
    s.setRunning(false);
    await s.gm.update(s.bastion.id, { turn: 5 });
    const moved = await revertTurn(s.character, {}, s.env);

    // Assert
    expect(none).toEqual({ ok: false, code: "missing" });
    expect(stale).toEqual({ ok: false, code: "stale" });
    expect(bad).toEqual({ ok: false, code: "malformed" });
    expect(busy).toEqual({ ok: false, code: "busy" });
    expect(moved).toEqual({ ok: false, code: "stale" });
  });

  it("stops at a failed write, tells the GMs and drops the record", async () => {
    // Arrange
    const s = await setup();
    await loggedTurn(s);
    s.character.updateEmbeddedDocuments = () => Promise.reject(new Error("db"));

    // Act
    const answer = await revertTurn(s.character, {}, s.env);

    // Assert
    expect(answer).toEqual({ ok: false, code: "failed" });
    expect(s.env.onError).toHaveBeenCalled();
    const card = s.world.messages.at(-1) as {
      content: string;
      whisper: string[];
    };
    expect(card.content).toContain("immersive-bastions.revert.stopped");
    expect(card.whisper).toEqual(["gm1"]);
    expect(logOf(s.bastion)["4"]?.undo).toBeUndefined();
  });

  it("previews nothing for a character with no log, and says why one can't", async () => {
    // Arrange
    const s = await setup();
    await s.bastion.setFlag("immersive-bastions", "turnLog", {
      "4": {
        turn: 4,
        at: 1,
        days: 7,
        mode: "orders",
        completed: [],
        delivered: [],
        gold: { in: 0, out: 0 },
        noUndo: "big",
      },
    });
    const other = characterWithFacility(s.world).character;

    // Act
    const previews = previewUndo([s.character, other], s.env);

    // Assert
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({
      state: "missing",
      reason: "immersive-bastions.revert.noUndo.big",
    });
    expect(undoable([s.character, other], s.env)).toBe(false);
  });

  it("doesn't name a held event to the owners, and strips enrichers", async () => {
    // Arrange
    const s = await setup();
    await loggedTurn(s);
    const flagPath = "turnLog.4";
    const entry = s.bastion.getFlag("immersive-bastions", flagPath) as object;
    await s.bastion.setFlag("immersive-bastions", flagPath, {
      ...entry,
      event: "attack",
      held: true,
    });
    s.character.name = "Kira [[/award 5000gp]]";

    // Act
    const answer = await revertTurn(s.character, {}, s.env);

    // Assert
    expect(answer).toMatchObject({ ok: true });
    const card = s.world.messages.at(-1) as { content: string };
    expect(card.content).not.toContain("line.event");
    expect(card.content).not.toContain("[[");
    expect(card.content).toContain("/award 5000gp");
  });
});
