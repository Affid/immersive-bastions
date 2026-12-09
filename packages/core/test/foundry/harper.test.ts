import { describe, expect, it, vi } from "vitest";
import { HARPER_HIDEOUT } from "../../src/domain/faerun-rooms.ts";
import { MAX_TRAININGS } from "../../src/domain/trainings.ts";
import { answerBenefit } from "../../src/foundry/benefit-answer.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { harperDone } from "../../src/foundry/harper-done.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { takeDeparted, visitorsAttacked } from "../../src/foundry/visitors.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };
const ISSUED = 40;

interface Made {
  readonly name?: string;
  readonly system?: unknown;
  readonly flags?: Record<string, { benefit?: { slot?: string } }>;
}

/** A character that keeps the effects made on it; one Training Area effect. */
function trainee(world: ReturnType<typeof fakeWorld>, name: string) {
  const actor = new FakeActor({
    name,
    type: "character",
    ownership: { default: 0, player1: 3 },
  });
  const created: Made[] = [];
  const deleted: string[] = [];
  Object.assign(actor, {
    effects: [
      { id: "yard", getFlag: () => ({ slot: "training", bastionId: "b0" }) },
    ],
    createEmbeddedDocuments: vi.fn((_t: string, data: readonly object[]) => {
      created.push(...(data as Made[]));
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn((_t: string, ids: readonly string[]) => {
      deleted.push(...ids);
      return Promise.resolve([]);
    }),
  });
  world.documents.set(actor.uuid, actor);
  return { actor, created, deleted };
}

async function setup(progress = { value: 7, max: 7, order: "empower" }) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: HARPER_HIDEOUT,
    progress: { ...progress, paid: true },
  });
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    entryId: null,
    order: "empower",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    trade: null,
    days: 7,
    costGp: 0,
    recruit: null,
    note: null,
    trainer: null,
    issuedAt: ISSUED,
    by: "player1",
  });
  const gm = memoryGmState();
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm,
    turnOf: () => 3,
    journals: { get: () => undefined, create: vi.fn() },
    drawImplement: () => Promise.resolve(undefined),
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility: real, bastion, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const trainingsOf = (ctx: Ctx): Record<string, { trainer?: string }> =>
  (ctx.bastion.getFlag(M, "trainings") ?? {}) as Record<
    string,
    { trainer?: string }
  >;

const lastCard = (ctx: Ctx): string =>
  JSON.stringify(ctx.world.messages.at(-1));

describe("the Harper Hideout's finished Empower", () => {
  it("leaves the Harper's training to answer on an even d2, with its card", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.rolls.push([2]);

    // Act
    await harperDone(ctx.facility, ctx.deps);

    // Assert
    const [training] = Object.values(trainingsOf(ctx));
    expect(training).toMatchObject({
      facilityId: ctx.facility.id,
      trainer: "harper",
      turn: 3,
    });
    const card = lastCard(ctx);
    expect(card).toContain("faerun.card.harperCame");
    expect(card).toContain("&quot;roll&quot;:&quot;2&quot;");
    expect(card).toContain('"card":"training"');
    expect(card).toContain(String((training as { id?: string }).id));
  });

  it("says no Harper came on an odd d2, and leaves nothing", async () => {
    const ctx = await setup();
    ctx.world.rolls.push([1]);

    await harperDone(ctx.facility, ctx.deps);

    expect(trainingsOf(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("faerun.card.harperNone");
  });

  it("gives nothing when an attack sent the Harper away, and rolls no die", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `departed.${ctx.facility.id}`, ISSUED);
    ctx.world.rolls.push([2]);

    // Act
    await harperDone(ctx.facility, ctx.deps);

    // Assert
    expect(ctx.world.rolls).toEqual([[2]]);
    expect(trainingsOf(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("faerun.card.harperLeft");
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({});
  });

  it("forgets a mark left from an older order and rolls as usual", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `departed.${ctx.facility.id}`, ISSUED - 10);
    ctx.world.rolls.push([2]);

    // Act
    await harperDone(ctx.facility, ctx.deps);

    // Assert
    expect(Object.keys(trainingsOf(ctx))).toHaveLength(1);
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({});
  });

  it("keeps no training when too many wait for an answer", async () => {
    // Arrange: as many trainings wait as are ever kept
    const ctx = await setup();
    const waiting = Object.fromEntries(
      Array.from({ length: MAX_TRAININGS }, (_, i) => [
        `t${String(i)}`,
        {
          id: `t${String(i)}`,
          facilityId: "f1",
          room: "Yard",
          trainer: "battle",
          turn: 1,
        },
      ]),
    );
    await ctx.bastion.setFlag(M, "trainings", waiting);
    ctx.world.rolls.push([2]);

    // Act
    await harperDone(ctx.facility, ctx.deps);

    // Assert
    expect(Object.keys(trainingsOf(ctx))).toHaveLength(MAX_TRAININGS);
    expect(lastCard(ctx)).toContain("benefits.card.trainingsFull");
  });

  it("is the outcome the Harper Hideout's Empower finishes with", async () => {
    const ctx = await setup();
    ctx.world.rolls.push([1]);

    await outcomeDone(ctx.facility, "harper", ctx.deps);

    expect(lastCard(ctx)).toContain("faerun.card.harperNone");
  });
});

describe("saying who trained with the Harper", () => {
  async function trained() {
    const ctx = await setup();
    ctx.world.rolls.push([2]);
    await harperDone(ctx.facility, ctx.deps);
    const [id] = Object.keys(trainingsOf(ctx));
    const answer = (trainees: object[]) =>
      answerBenefit(
        { character: ctx.character, bastion: ctx.bastion },
        {
          characterUuid: ctx.character.uuid,
          action: "train",
          choiceId: id,
          trainees,
        },
        PLAYER,
        ctx.deps,
      );
    return { ...ctx, answer };
  }

  it("gives the skill picked in the Harper's own slot, beside a Training Area's", async () => {
    // Arrange
    const ctx = await trained();
    const ann = trainee(ctx.world, "Ann");

    // Act
    const result = await ctx.answer([{ uuid: ann.actor.uuid, skill: "inv" }]);

    // Assert
    expect(result).toEqual({ ok: true, value: "trained" });
    expect(ann.deleted).toEqual([]);
    expect(ann.created[0]?.system).toEqual({
      changes: [{ key: "system.skills.inv.value", type: "upgrade", value: 1 }],
    });
    expect(ann.created[0]?.flags?.[M]?.benefit?.slot).toBe(
      `room.${HARPER_HIDEOUT}`,
    );
    expect(ann.created[0]?.name).toContain(
      `benefits.name.room.${HARPER_HIDEOUT}`,
    );
    expect(lastCard(ctx)).toContain("benefits.card.trained");
    expect(trainingsOf(ctx)).toEqual({});
  });

  it("refuses a skill the Harper doesn't teach, or none", async () => {
    // Arrange
    const ctx = await trained();
    const ann = trainee(ctx.world, "Ann");

    // Act
    const stealth = await ctx.answer([{ uuid: ann.actor.uuid, skill: "ste" }]);
    const none = await ctx.answer([{ uuid: ann.actor.uuid }]);

    // Assert
    expect(stealth).toEqual({ ok: false, code: "malformed" });
    expect(none).toEqual({ ok: false, code: "malformed" });
    expect(Object.keys(trainingsOf(ctx))).toHaveLength(1);
  });

  it("refuses once the room is no Harper Hideout", async () => {
    // Arrange
    const ctx = await trained();
    const ann = trainee(ctx.world, "Ann");
    await ctx.facility.update({ "system.identifier": "something-else" });

    // Act
    const result = await ctx.answer([{ uuid: ann.actor.uuid, skill: "dec" }]);

    // Assert
    expect(result).toEqual({ ok: false, code: "missing" });
  });
});

describe("visitorsAttacked", () => {
  it("marks a running Harper Hideout with its order's issue time", async () => {
    const ctx = await setup({ value: 3, max: 7, order: "empower" });

    await visitorsAttacked(ctx.character, ctx.bastion);

    expect(ctx.bastion.getFlag(M, "departed")).toEqual({
      [ctx.facility.id]: ISSUED,
    });
  });

  it("marks nothing for an idle room or a bastion without visitors", async () => {
    // Arrange
    const idle = await setup({ value: 0, max: 0, order: "" });
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "trainingArea", {
      progress: { value: 3, max: 7, order: "empower", paid: true },
    });
    const bastion = await ensureStorage(world, character);

    // Act
    await visitorsAttacked(idle.character, idle.bastion);
    await visitorsAttacked(character, bastion);

    // Assert
    expect(idle.bastion.getFlag(M, "departed")).toBeUndefined();
    expect(bastion.getFlag(M, "departed")).toBeUndefined();
  });

  it("marks nothing for an order with no record, as a macro's", async () => {
    // Arrange
    const ctx = await setup({ value: 3, max: 7, order: "empower" });
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, null);

    // Act
    await visitorsAttacked(ctx.character, ctx.bastion);

    // Assert
    expect(ctx.bastion.getFlag(M, "departed")).toBeUndefined();
  });
});

describe("takeDeparted", () => {
  it("counts no leftover mark for an order with no record", async () => {
    // Arrange: a mark of 0, as an unrecorded order once got
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}`, null);
    await ctx.bastion.setFlag(M, `departed.${ctx.facility.id}`, 0);

    // Act
    const away = await takeDeparted(ctx.bastion, ctx.facility.id);

    // Assert
    expect(away).toBe(false);
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({});
  });
});
