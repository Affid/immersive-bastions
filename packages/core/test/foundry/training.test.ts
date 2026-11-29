import { describe, expect, it, vi } from "vitest";
import { answerBenefit } from "../../src/foundry/benefit-answer.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { closeDueTrainings } from "../../src/foundry/training-close.ts";
import { trainingDone } from "../../src/foundry/training-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };

/** A character that keeps the effects created on it. */
function trainee(
  world: ReturnType<typeof fakeWorld>,
  name: string,
  profs: readonly string[] = [],
  owner = "player1",
  live = false,
) {
  const actor = new FakeActor({
    name,
    type: "character",
    ownership: { default: 0, [owner]: 3 },
    system: { traits: { weaponProf: { value: new Set(profs) } } },
  });
  const created: { name?: string; system?: unknown }[] = [];
  const effects = live
    ? [{ id: "old", getFlag: () => ({ slot: "training", bastionId: "b0" }) }]
    : [];
  Object.assign(actor, {
    effects,
    createEmbeddedDocuments: vi.fn((_t: string, data: readonly object[]) => {
      created.push(...(data as { name?: string }[]));
      return Promise.resolve([]);
    }),
    deleteEmbeddedDocuments: vi.fn(() => Promise.resolve([])),
  });
  world.documents.set(actor.uuid, actor);
  return { actor, created };
}

async function setup(trainer: string | null = "skills") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "trainingArea");
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    entryId: null,
    order: "empower",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "vast",
    trade: null,
    days: 7,
    costGp: 0,
    recruit: null,
    note: null,
    trainer,
    issuedAt: 1,
    by: "player1",
  });
  const gm = memoryGmState();
  await gm.update(bastion.id, { turn: 3 });
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm,
    turnOf: () => 3,
    journals: { get: () => undefined, create: vi.fn() },
    drawImplement: () => Promise.resolve(undefined),
    weaponName: (key: string) => `Weapon ${key}`,
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility, real, bastion, gm, deps };
}

const trainingsOf = (bastion: FakeActor): Record<string, { id: string }> =>
  (bastion.getFlag(M, "trainings") ?? {}) as Record<string, { id: string }>;

describe("a Training Area's finished Empower", () => {
  it("leaves a choice with the recorded trainer, and a card naming it", async () => {
    // Arrange
    const ctx = await setup("weapon");

    // Act
    await trainingDone(ctx.real, ctx.deps);

    // Assert
    const [training] = Object.values(trainingsOf(ctx.bastion));
    expect(training).toMatchObject({
      facilityId: ctx.facility.id,
      trainer: "weapon",
      turn: 3,
    });
    const card = JSON.stringify(ctx.world.messages.at(-1));
    expect(card).toContain("benefits.card.trainingDone");
    expect(card).toContain(training?.id ?? "none");
  });

  it("leaves no choice when no trainer was chosen", async () => {
    const ctx = await setup(null);
    await trainingDone(ctx.real, ctx.deps);
    expect(trainingsOf(ctx.bastion)).toEqual({});
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.noTrainer",
    );
  });
});

describe("saying who trained", () => {
  async function trained(trainer: string) {
    const ctx = await setup(trainer);
    await trainingDone(ctx.real, ctx.deps);
    const [training] = Object.values(trainingsOf(ctx.bastion));
    const answer = (trainees: object[]) =>
      answerBenefit(
        { character: ctx.character, bastion: ctx.bastion },
        {
          characterUuid: ctx.character.uuid,
          action: "train",
          choiceId: training?.id,
          trainees,
        },
        PLAYER,
        ctx.deps,
      );
    return { ...ctx, answer };
  }

  it("gives each trainee the trainer's benefit, then ends the choice", async () => {
    // Arrange
    const ctx = await trained("skills");
    const ann = trainee(ctx.world, "Ann");
    const bo = trainee(ctx.world, "Bo");

    // Act
    const result = await ctx.answer([
      { uuid: ann.actor.uuid, skill: "ste" },
      { uuid: bo.actor.uuid, skill: "ath" },
    ]);

    // Assert
    expect(result).toEqual({ ok: true, value: "trained" });
    expect(ann.created[0]?.system).toEqual({
      changes: [{ key: "system.skills.ste.value", type: "upgrade", value: 1 }],
    });
    expect(bo.created).toHaveLength(1);
    expect(trainingsOf(ctx.bastion)).toEqual({});
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.trained",
    );
  });

  it("gives the weapon's mastery to a trainee already proficient with its kind", async () => {
    // Arrange
    const ctx = await trained("weapon");
    const ann = trainee(ctx.world, "Ann", ["mar"]);
    const bo = trainee(ctx.world, "Bo");

    // Act
    await ctx.answer([
      { uuid: ann.actor.uuid, weapon: "longsword" },
      { uuid: bo.actor.uuid, weapon: "longsword" },
    ]);

    // Assert
    expect(JSON.stringify(ann.created[0])).toContain(
      "weaponProf.mastery.value",
    );
    expect(JSON.stringify(bo.created[0])).toContain(
      '"system.traits.weaponProf.value"',
    );
    expect(ann.created[0]?.name).toContain("Weapon longsword");
  });

  it("refuses a missing pick, an unknown weapon, a non-character or a spent choice", async () => {
    // Arrange
    const skills = await trained("skills");
    const weapon = await trained("weapon");
    const ann = trainee(skills.world, "Ann");
    const bo = trainee(weapon.world, "Bo");
    const rat = new FakeActor({ name: "Rat", type: "npc" });
    skills.world.documents.set(rat.uuid, rat);

    // Act
    const noSkill = await skills.answer([{ uuid: ann.actor.uuid }]);
    const badWeapon = await weapon.answer([
      { uuid: bo.actor.uuid, weapon: "lightsaber" },
    ]);
    const notCharacter = await skills.answer([
      { uuid: rat.uuid, skill: "ste" },
    ]);
    await skills.answer([{ uuid: ann.actor.uuid, skill: "ste" }]);
    const spent = await skills.answer([{ uuid: ann.actor.uuid, skill: "ste" }]);

    // Assert
    expect(noSkill).toEqual({ ok: false, code: "malformed" });
    expect(badWeapon).toEqual({ ok: false, code: "malformed" });
    expect(notCharacter).toEqual({ ok: false, code: "missing" });
    expect(spent).toEqual({ ok: false, code: "missing" });
  });
});

describe("training another player's character", () => {
  async function trainedAs(caller: { id: string; isGM: boolean }) {
    const ctx = await setup("battle");
    await trainingDone(ctx.real, ctx.deps);
    const [training] = Object.values(trainingsOf(ctx.bastion));
    const friend = trainee(ctx.world, "Friend", [], "player2", true);
    const answer = await answerBenefit(
      { character: ctx.character, bastion: ctx.bastion },
      {
        characterUuid: ctx.character.uuid,
        action: "train",
        choiceId: training?.id,
        trainees: [{ uuid: friend.actor.uuid }],
      },
      caller,
      { ...ctx.deps, userOwns: (userId: string) => userId === "gm1" },
    );
    return { answer, friend };
  }

  it("keeps the training benefit they have, unless a GM answers", async () => {
    // Act
    const player = await trainedAs({ id: "player1", isGM: false });
    const gm = await trainedAs({ id: "gm1", isGM: true });

    // Assert
    expect(player.answer).toEqual({ ok: true, value: "trained" });
    expect(player.friend.created).toEqual([]);
    expect(gm.friend.created).toHaveLength(1);
  });
});

describe("a training left unanswered", () => {
  it("lapses at the end of the next turn, with a card", async () => {
    // Arrange
    const ctx = await setup("battle");
    await trainingDone(ctx.real, ctx.deps);
    const sameTurn = { ...ctx.deps, turnOf: () => 3 };
    const nextTurn = { ...ctx.deps, turnOf: () => 4 };

    // Act
    await closeDueTrainings(ctx.character, sameTurn);
    const kept = Object.keys(trainingsOf(ctx.bastion)).length;
    await closeDueTrainings(ctx.character, nextTurn);

    // Assert
    expect(kept).toBe(1);
    expect(trainingsOf(ctx.bastion)).toEqual({});
    expect(JSON.stringify(ctx.world.messages.at(-1))).toContain(
      "benefits.card.trainingLapsed",
    );
  });
});
