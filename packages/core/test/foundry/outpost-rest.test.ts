import { describe, expect, it } from "vitest";
import { DRAGONMARK_OUTPOST } from "../../src/domain/khorvaire-rooms.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { outpostRest } from "../../src/foundry/outpost-rest.ts";
import { answerRest } from "../../src/foundry/rest-answer.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const SLOT = "room.dragonmark-outpost";

interface Change {
  readonly key: string;
  readonly phase?: string;
}

interface Made {
  readonly id: string;
  readonly data: {
    readonly flags: Record<string, { benefit?: { slot?: string } }>;
    readonly system: { readonly changes: readonly Change[] };
    readonly description?: string;
    readonly origin?: string;
  };
  getFlag(scope: string, key: string): unknown;
}

/**
 * An owner whose level 2 slots dnd5e works out again after each effect
 * change: the base max plus one per final-phase change to it.
 */
function slotsAsDnd5e(owner: FakeActor, base: number, value: number) {
  const effects: Made[] = [];
  const spells = { spell2: { value, max: base } };
  const prepare = () => {
    const extra = effects
      .flatMap((e) => e.data.system.changes)
      .filter((c) => c.key === "system.spells.spell2.max")
      .filter((c) => c.phase === "final").length;
    spells.spell2.max = base + extra;
  };
  Object.assign(owner.system, { spells });
  Object.assign(owner, {
    effects,
    createEmbeddedDocuments: (type: string, data: readonly object[]) => {
      if (type !== "ActiveEffect") return Promise.resolve([]);
      for (const d of data as Made["data"][])
        effects.push({
          id: `e${String(effects.length)}`,
          data: d,
          getFlag: (scope, key) => d.flags[scope]?.[key as "benefit"],
        });
      prepare();
      return Promise.resolve([]);
    },
    deleteEmbeddedDocuments: (_type: string, ids: readonly string[]) => {
      for (const id of ids)
        effects.splice(
          effects.findIndex((e) => e.id === id),
          1,
        );
      prepare();
      return Promise.resolve([]);
    },
  });
  return { effects, spells };
}

async function setup(
  options: { mark?: boolean; usable?: boolean; value?: number } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: DRAGONMARK_OUTPOST,
    building: { built: options.usable ?? true },
  });
  if (options.mark ?? true)
    character.addItem({
      name: "Mark of Making",
      type: "feat",
      system: {
        identifier: "mark-making",
        type: { value: "feat", subtype: "dragonmark" },
      },
    });
  const bastion = await ensureStorage(world, character);
  const owner = slotsAsDnd5e(character, 3, options.value ?? 3);
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  const rest = (kind: "short" | "long", atBastion: boolean) =>
    outpostRest(character, bastion, kind, atBastion, deps);
  return { world, character, facility, bastion, deps, rest, ...owner };
}

describe("outpostRest", () => {
  it("gives one more level 2 slot after a long rest at the bastion, in dnd5e's final phase", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const lines = await ctx.rest("long", true);

    // Assert
    expect(ctx.effects).toHaveLength(1);
    const made = ctx.effects[0]?.data;
    expect(made?.flags[M]?.benefit?.slot).toBe(SLOT);
    expect(made?.system.changes).toEqual([
      {
        key: "system.spells.spell2.max",
        type: "add",
        value: 1,
        phase: "final",
      },
    ]);
    expect(made?.origin).toBe(ctx.facility.uuid);
    expect(ctx.spells.spell2).toEqual({ value: 4, max: 4 });
    expect(lines).toEqual([`${M}.dragonmark.rest.slot`]);
  });

  it("keeps the slot on the next long rest at the bastion, which dnd5e refilled", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.rest("long", true);
    ctx.spells.spell2.value = 4;

    // Act
    const lines = await ctx.rest("long", true);

    // Assert
    expect(ctx.effects).toHaveLength(1);
    expect(ctx.spells.spell2).toEqual({ value: 4, max: 4 });
    expect(lines).toEqual([`${M}.dragonmark.rest.slot`]);
  });

  it("takes it off after a long rest elsewhere, lowering the slots to the new max", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.rest("long", true);
    ctx.spells.spell2.value = 4;

    // Act
    const lines = await ctx.rest("long", false);

    // Assert
    expect(ctx.effects).toHaveLength(0);
    expect(ctx.spells.spell2).toEqual({ value: 3, max: 3 });
    expect(lines).toEqual([`${M}.dragonmark.rest.end`]);
  });

  it("leaves slots spent below the new max alone when it ends", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.rest("long", true);
    ctx.spells.spell2.value = 1;

    // Act
    await ctx.rest("long", false);

    // Assert
    expect(ctx.spells.spell2).toEqual({ value: 1, max: 3 });
  });

  it("gives nothing without a Dragonmark feat, or with the Outpost not built", async () => {
    // Arrange
    const unmarked = await setup({ mark: false });
    const unbuilt = await setup({ usable: false });

    // Act and assert
    expect(await unmarked.rest("long", true)).toEqual([]);
    expect(await unbuilt.rest("long", true)).toEqual([]);
    expect(unmarked.effects).toHaveLength(0);
    expect(unbuilt.effects).toHaveLength(0);
  });

  it("does nothing on a short rest", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.rest("long", true);

    // Act
    const lines = await ctx.rest("short", false);

    // Assert
    expect(lines).toEqual([]);
    expect(ctx.effects).toHaveLength(1);
  });

  it("is told on the bastion rest card", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    await answerRest(
      ctx.character,
      {
        characterUuid: ctx.character.uuid,
        action: "rest",
        kind: "long",
        atBastion: true,
        slot: null,
      },
      { id: "player1", isGM: false },
      { ...ctx.deps, gm: memoryGmState(), picks: {} },
    );

    // Assert
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      `${M}.dragonmark.rest.slot`,
    );
    expect(ctx.spells.spell2.max).toBe(4);
  });
});
