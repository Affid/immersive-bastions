import { describe, expect, it, vi } from "vitest";
import { DRAGONMARK_OUTPOST } from "../../src/domain/khorvaire-rooms.ts";
import { outcomeOf } from "../../src/domain/outcomes.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { endTurnLog, startTurnLog } from "../../src/foundry/turn-log-write.ts";
import { revertTurn } from "../../src/foundry/turn-undo-run.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import {
  favorDone,
  outpostAll,
  outpostHouse,
} from "../../src/foundry/outpost-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const CANNITH = `${M}.dragonmark.house.cannith`;

async function setup(renown: boolean, house: string | null = "cannith") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: DRAGONMARK_OUTPOST,
  });
  facility.name = "Outpost";
  if (house) await facility.setFlag(M, "house", house);
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    renownOn: () => renown,
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, deps };
}

const renownItems = (ctx: Awaited<ReturnType<typeof setup>>) =>
  ctx.character.items.all.filter((i) => i.type === "renown");

const lastCard = (world: ReturnType<typeof fakeWorld>): string =>
  JSON.stringify(world.messages.at(-1));

describe("outpostHouse", () => {
  it("gives the owner +1 renown with the house picked, with dnd5e's Renown on, and marks the room", async () => {
    // Arrange
    const ctx = await setup(true);

    // Act
    await outpostHouse(ctx.real, ctx.deps);

    // Assert
    const items = renownItems(ctx);
    expect(items).toHaveLength(1);
    expect(items[0]?.name).toBe(
      `${M}.dragonmark.renownName ${JSON.stringify({ name: "Hero", house: CANNITH })}`,
    );
    expect(items[0]?.system).toEqual({
      modifiers: [{ faction: "house-cannith", value: 1 }],
    });
    expect(items[0]?.flags).toEqual({ [M]: { renown: ctx.facility.uuid } });
    expect(ctx.facility.getFlag(M, "renownGiven")).toBe(true);
    expect(lastCard(ctx.world)).toContain(`${M}.dragonmark.card.renown `);
    expect(ctx.world.messages.at(-1)).toMatchObject({
      whisper: ["player1", "gm1"],
    });
  });

  it("gives it once, even when a GM changes the house later", async () => {
    // Arrange
    const ctx = await setup(true);
    await outpostHouse(ctx.real, ctx.deps);
    await ctx.facility.setFlag(M, "house", "orien");

    // Act
    await outpostHouse(ctx.real, ctx.deps);

    // Assert
    expect(renownItems(ctx)).toHaveLength(1);
    expect(ctx.world.messages).toHaveLength(1);
  });

  it("only posts a card saying to note it with Renown off", async () => {
    // Arrange
    const ctx = await setup(false);

    // Act
    await outpostHouse(ctx.real, ctx.deps);

    // Assert
    expect(renownItems(ctx)).toHaveLength(0);
    expect(lastCard(ctx.world)).toContain(`${M}.dragonmark.card.renownNote`);
    expect(ctx.facility.getFlag(M, "renownGiven")).toBe(true);
  });

  it("does nothing before a house is picked, or for another room", async () => {
    // Arrange
    const none = await setup(true, null);
    const other = await setup(true);
    const smithy = characterWithFacility(other.world, "smithy").facility;
    await smithy.setFlag(M, "house", "cannith");

    // Act
    await outpostHouse(none.real, none.deps);
    await outpostHouse(smithy as unknown as FacilityItem, other.deps);

    // Assert
    expect(none.world.messages).toHaveLength(0);
    expect(other.world.messages).toHaveLength(0);
  });

  it("gives no renown for a house that isn't one of the 13", async () => {
    // Arrange: a word written to the flag from the console
    const ctx = await setup(true, "nobody");

    // Act
    await outpostHouse(ctx.real, ctx.deps);

    // Assert
    expect(renownItems(ctx)).toEqual([]);
    expect(ctx.world.messages).toHaveLength(0);
    expect(ctx.facility.getFlag(M, "renownGiven")).toBeUndefined();
  });

  it("does nothing for a facility without a character", async () => {
    // Arrange
    const ctx = await setup(true);
    const loose = { ...ctx.real, parent: null } as unknown as FacilityItem;

    // Act
    await outpostHouse(loose, ctx.deps);

    // Assert
    expect(ctx.world.messages).toHaveLength(0);
  });
});

describe("outpostAll", () => {
  it("gives the renown a house saved while no GM was on still owes", async () => {
    // Arrange
    const ctx = await setup(true);
    const done = await setup(true);
    await done.facility.setFlag(M, "renownGiven", true);

    // Act
    await outpostAll([ctx.character, done.character], ctx.deps);

    // Assert
    expect(renownItems(ctx)).toHaveLength(1);
    expect(renownItems(done)).toHaveLength(0);
  });
});

describe("favorDone", () => {
  it("notes the owner's renown with the house, with Renown on, and posts the favor", async () => {
    // Arrange
    const ctx = await setup(true);
    ctx.character.addItem({
      name: "Renown",
      type: "renown",
      system: { modifiers: [{ faction: "house-cannith", value: 12 }] },
    });

    // Act
    await favorDone(ctx.real, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "favorAt")).toBe(12);
    const card = lastCard(ctx.world);
    expect(card).toContain(`${M}.dragonmark.card.favor `);
    expect(card).toContain(`${M}.dragonmark.card.favorAt`);
    expect(card).toContain("&quot;renown&quot;:&quot;12&quot;");
  });

  it("leaves the count to the table with Renown off", async () => {
    // Arrange
    const ctx = await setup(false);

    // Act
    await favorDone(ctx.real, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "favorAt")).toBeUndefined();
    expect(lastCard(ctx.world)).toContain(`${M}.dragonmark.card.favorNote`);
  });

  it("names the owner's house as theirs when none is picked", async () => {
    // Arrange
    const ctx = await setup(true, null);

    // Act
    await favorDone(ctx.real, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "favorAt")).toBeUndefined();
    const card = lastCard(ctx.world);
    expect(card).toContain(`${M}.dragonmark.houseNone`);
    expect(card).toContain(`${M}.dragonmark.card.favorNote`);
  });

  it("treats a house that isn't one of the 13 as none", async () => {
    // Arrange
    const ctx = await setup(true, "nobody");

    // Act
    await favorDone(ctx.real, ctx.deps);

    // Assert
    expect(ctx.facility.getFlag(M, "favorAt")).toBeUndefined();
    expect(lastCard(ctx.world)).toContain(`${M}.dragonmark.houseNone`);
  });

  it("does nothing for a facility without a character", async () => {
    // Arrange
    const ctx = await setup(true);
    const loose = { ...ctx.real, parent: null } as unknown as FacilityItem;

    // Act
    await favorDone(loose, ctx.deps);

    // Assert
    expect(ctx.world.messages).toHaveLength(0);
  });
});

describe("the Outpost's outcome", () => {
  it("is the Empower's", () => {
    expect(outcomeOf(DRAGONMARK_OUTPOST, "empower")).toBe("favor");
    expect(outcomeOf(DRAGONMARK_OUTPOST, "enlarge")).toBeUndefined();
  });

  it("is done by the GM's outcomes", async () => {
    // Arrange
    const ctx = await setup(false);
    const deps = {
      port: ctx.world.port,
      recipients: () => ["gm1"],
      journals: { get: () => undefined, create: vi.fn() },
      turnOf: () => 1,
      drawImplement: () => Promise.resolve(undefined),
      gm: memoryGmState(),
    };

    // Act
    await outcomeDone(ctx.real, "favor", deps);

    // Assert
    expect(lastCard(ctx.world)).toContain(`${M}.dragonmark.card.favor `);
  });
});

describe("undoing the bastion turn House Favor finished in", () => {
  it("puts back the renown the favor was used at before", async () => {
    // Arrange
    const ctx = await setup(true);
    await ctx.facility.setFlag(M, "favorAt", 10);
    ctx.character.addItem({
      name: "Renown",
      type: "renown",
      system: { modifiers: [{ faction: "house-cannith", value: 12 }] },
    });
    const { bastion } = ctx;
    const gm = memoryGmState();
    await gm.update(bastion.id, { turn: 3 });
    const env = {
      port: ctx.world.port,
      gm,
      messages: () => [],
      journals: { get: () => undefined },
      isRunning: () => false,
      recipients: () => ["gm1"],
      forget: vi.fn(),
      onError: vi.fn(),
    };
    const logEnv = {
      ...env,
      hooks: { on: () => 1 },
      serial: createSerializer(),
      wait: () => Promise.resolve(),
    };
    await startTurnLog(ctx.character, 7, logEnv);
    await favorDone(ctx.real, ctx.deps);
    await gm.update(bastion.id, { turn: 4 });
    await endTurnLog(ctx.character, logEnv);
    expect(ctx.facility.getFlag(M, "favorAt")).toBe(12);

    // Act
    const answer = await revertTurn(ctx.character, { turn: 4 }, env);

    // Assert
    expect(answer).toMatchObject({ ok: true });
    expect(ctx.facility.getFlag(M, "favorAt")).toBe(10);
  });
});
