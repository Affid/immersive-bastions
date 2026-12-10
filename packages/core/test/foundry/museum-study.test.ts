import { describe, expect, it, vi } from "vitest";
import { answerBenefit } from "../../src/foundry/benefit-answer.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { passStudy } from "../../src/foundry/museum-study.ts";
import { answerRest } from "../../src/foundry/rest-answer.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };
const GM = { id: "gm1", isGM: true };
const DAY = 86_400;

async function setup(size = "roomy") {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: "museum",
    size,
  });
  await facility.setFlag(M, "origins", ["khyber"]);
  // A rest reads the owner's effects (the Dragonmark Outpost's slot).
  Object.assign(character, { effects: [] });
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm: memoryGmState(),
  };
  const ask = (
    action: string,
    origin: string | undefined = "khyber",
    caller = PLAYER,
  ) =>
    answerBenefit(
      { character, bastion },
      {
        characterUuid: character.uuid,
        action,
        facilityId: facility.id,
        ...(origin ? { origin } : {}),
      },
      caller,
      deps,
    );
  const rest = (kind: "short" | "long", atBastion: boolean | null = true) =>
    answerRest(
      character,
      {
        characterUuid: character.uuid,
        action: "rest",
        kind,
        atBastion,
        slot: null,
      },
      PLAYER,
      { ...deps, picks: {} },
    );
  return { world, character, facility, bastion, deps, ask, rest };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

/** A copy: the fake's flags change in place. */
const studyOf = (ctx: Ctx): unknown =>
  structuredClone(ctx.bastion.getFlag(M, "study"));

const lastCard = (world: FakeWorld): string =>
  JSON.stringify(world.messages.at(-1) ?? null);

const charms = (actor: FakeActor): string[] =>
  actor.items.all.filter((i) => i.type === "feat").map((i) => i.name);

/** A Museum charm the character holds, made as the module makes them. */
function holdCharm(actor: FakeActor, key = "museumDhakaan"): void {
  actor.addItem({
    name: key,
    type: "feat",
    system: { uses: { max: "1", spent: 0 } },
    flags: {
      [M]: {
        restItem: { kind: "charm", key, facilityId: null, expiresAt: null },
      },
    },
  });
}

async function studied(ctx: Ctx): Promise<void> {
  await ctx.ask("study");
  await passStudy(ctx.character, ctx.bastion, 7, ctx.deps);
}

describe("starting and stopping a study at the Museum", () => {
  it("starts a study of a picked treasure, once, and stops it", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const started = await ctx.ask("study");
    const again = await ctx.ask("study");
    const during = studyOf(ctx);
    const startCard = JSON.stringify(ctx.world.messages[0]);
    const stopped = await ctx.ask("endStudy", undefined);

    // Assert
    expect(started).toEqual({ ok: true, value: "studying" });
    expect(again).toEqual({ ok: false, code: "already" });
    expect(during).toEqual({
      facilityId: ctx.facility.id,
      origin: "khyber",
      days: 0,
      startedAt: 1000,
    });
    expect(startCard).toContain("museum.card.studying");
    expect(stopped).toEqual({ ok: true, value: "stopped" });
    expect(studyOf(ctx)).toBeUndefined();
    expect(lastCard(ctx.world)).toContain("museum.card.stopped");
  });

  it("refuses a treasure the Museum hasn't got, and a room that isn't a Museum", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const other = await ctx.ask("study", "dhakaan");
    await ctx.facility.update({ "system.identifier": "kundarak-vault" });
    const vault = await ctx.ask("study");

    // Assert
    expect(other).toEqual({ ok: false, code: "missing" });
    expect(vault).toEqual({ ok: false, code: "missing" });
    expect(studyOf(ctx)).toBeUndefined();
  });

  it("refuses an owner who is away, but not a GM", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    const owner = await ctx.ask("study");
    const gm = await ctx.ask("study", "khyber", GM);

    // Assert
    expect(owner).toEqual({ ok: false, code: "away" });
    expect(gm).toEqual({ ok: true, value: "studying" });
  });

  it("refuses a study while the owner holds a Museum charm, even to a GM", async () => {
    // Arrange
    const ctx = await setup();
    holdCharm(ctx.character);

    // Act
    const owner = await ctx.ask("study");
    const gm = await ctx.ask("study", "khyber", GM);

    // Assert
    expect(owner).toEqual({ ok: true, value: "held" });
    expect(gm).toEqual({ ok: true, value: "held" });
    expect(studyOf(ctx)).toBeUndefined();
  });

  it("lets another Museum start a study when the studied one is gone", async () => {
    // Arrange: Museum A deleted with no hook run, so its study stays
    const ctx = await setup();
    const other = ctx.character.addItem({
      name: "Museum B",
      type: "facility",
      system: { type: { value: "special", subtype: "" }, identifier: "museum" },
      flags: { [M]: { origins: ["dhakaan"] } },
    });
    await ctx.ask("study");
    await ctx.facility.delete();

    // Act
    const answer = await answerBenefit(
      { character: ctx.character, bastion: ctx.bastion },
      {
        characterUuid: ctx.character.uuid,
        action: "study",
        facilityId: other.id,
        origin: "dhakaan",
      },
      PLAYER,
      ctx.deps,
    );

    // Assert
    expect(answer).toEqual({ ok: true, value: "studying" });
    expect(studyOf(ctx)).toMatchObject({
      facilityId: other.id,
      origin: "dhakaan",
      days: 0,
    });
  });

  it("starts no study while the owner holds an unspent Museum charm, but a spent one doesn't count", async () => {
    // Arrange
    const ctx = await setup();
    holdCharm(ctx.character);
    const charm = ctx.character.items.all.at(-1);
    const before = await ctx.ask("study");
    await charm?.update({ system: { uses: { spent: 1 } } });

    // Act
    const after = await ctx.ask("study");

    // Assert
    expect(before).toEqual({ ok: true, value: "held" });
    expect(after).toEqual({ ok: true, value: "studying" });
  });

  it("refuses to stop what isn't under way here", async () => {
    const ctx = await setup();
    expect(await ctx.ask("endStudy", undefined)).toEqual({
      ok: false,
      code: "missing",
    });
  });
});

describe("the days of a study", () => {
  it("counts the days up to 7, then says the charm waits for a long rest", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.ask("study");

    // Act
    await passStudy(ctx.character, ctx.bastion, 4, ctx.deps);
    const midway = studyOf(ctx);
    await passStudy(ctx.character, ctx.bastion, 5, ctx.deps);
    const done = studyOf(ctx);
    const cards = ctx.world.messages.length;
    await passStudy(ctx.character, ctx.bastion, 7, ctx.deps);

    // Assert
    expect(midway).toMatchObject({ days: 4 });
    expect(done).toMatchObject({ days: 7 });
    expect(lastCard(ctx.world)).toContain("museum.card.studied");
    expect(ctx.world.messages).toHaveLength(cards);
    expect(studyOf(ctx)).toMatchObject({ days: 7 });
  });

  it("is voided when an advance finds the owner away before the 7 days", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.ask("study");
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    await passStudy(ctx.character, ctx.bastion, 2, ctx.deps);

    // Assert
    expect(studyOf(ctx)).toBeUndefined();
    expect(lastCard(ctx.world)).toContain("museum.card.voided");
  });

  it("keeps a finished study while the owner is away", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    await ctx.bastion.setFlag(M, "presence", { away: true });

    // Act
    await passStudy(ctx.character, ctx.bastion, 3, ctx.deps);

    // Assert
    expect(studyOf(ctx)).toMatchObject({ days: 7 });
  });

  it("ends a study whose Museum is gone, without a card", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    const cards = ctx.world.messages.length;
    await ctx.facility.delete();

    // Act
    await passStudy(ctx.character, ctx.bastion, 1, ctx.deps);

    // Assert
    expect(studyOf(ctx)).toBeUndefined();
    expect(ctx.world.messages).toHaveLength(cards);
  });

  it("does nothing without a study", async () => {
    const ctx = await setup();
    await passStudy(ctx.character, ctx.bastion, 7, ctx.deps);
    expect(ctx.world.messages).toEqual([]);
  });
});

describe("the treasure's charm at a long rest", () => {
  it("comes at the owner's next long rest at the bastion, for 7 days, and ends the study", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);

    // Act
    const short = await ctx.rest("short");
    const away = await ctx.rest("long", false);
    const before = charms(ctx.character);
    await ctx.rest("long");
    const charm = ctx.character.items.all.find((i) => i.type === "feat");

    // Assert
    expect(short.ok && away.ok).toBe(true);
    expect(before).toEqual([]);
    expect(charms(ctx.character)).toEqual([
      `${M}.rests.charm.museumKhyber.name`,
    ]);
    expect(charm?.getFlag(M, "restItem")).toMatchObject({
      key: "museumKhyber",
      facilityId: ctx.facility.id,
      expiresAt: 1000 + 7 * DAY,
    });
    expect(studyOf(ctx)).toBeUndefined();
    expect(lastCard(ctx.world)).toContain(`${M}.rests.card.charm`);
  });

  it("gives nothing before the 7 days are done", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.ask("study");
    await passStudy(ctx.character, ctx.bastion, 6, ctx.deps);

    // Act
    await ctx.rest("long");

    // Assert
    expect(charms(ctx.character)).toEqual([]);
    expect(studyOf(ctx)).toMatchObject({ days: 6 });
  });

  it("waits while the owner holds a Museum charm, and says so", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    holdCharm(ctx.character);

    // Act
    await ctx.rest("long");

    // Assert
    expect(charms(ctx.character)).toEqual(["museumDhakaan"]);
    expect(studyOf(ctx)).toMatchObject({ days: 7 });
    expect(lastCard(ctx.world)).toContain("museum.restHeld");
  });

  it("keeps the study when the charm can't be made, says so, and gives it once at the next long rest", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    const make = ctx.character.createEmbeddedDocuments.bind(ctx.character);
    const failing = Object.assign(ctx.character, {
      createEmbeddedDocuments: () => Promise.reject(new Error("refused")),
    });
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    // Act
    await ctx.rest("long");
    const failedCard = lastCard(ctx.world);
    const kept = studyOf(ctx);
    Object.assign(failing, { createEmbeddedDocuments: make });
    await ctx.rest("long");
    await ctx.rest("long");

    // Assert
    expect(failedCard).toContain("museum.restFailed");
    expect(kept).toMatchObject({ days: 7 });
    expect(error).toHaveBeenCalled();
    expect(charms(ctx.character)).toEqual([
      `${M}.rests.charm.museumKhyber.name`,
    ]);
    expect(studyOf(ctx)).toBeUndefined();
    error.mockRestore();
  });

  it("ends the study when the charm was made though the call failed", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    const make = ctx.character.createEmbeddedDocuments.bind(ctx.character);
    Object.assign(ctx.character, {
      createEmbeddedDocuments: async (type: "Item", data: object[]) => {
        await make(type, data);
        throw new Error("timed out");
      },
    });
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    // Act
    await ctx.rest("long");

    // Assert
    expect(charms(ctx.character)).toEqual([
      `${M}.rests.charm.museumKhyber.name`,
    ]);
    expect(studyOf(ctx)).toBeUndefined();
    expect(lastCard(ctx.world)).not.toContain("museum.restFailed");
    error.mockRestore();
  });

  it("keeps the study when the charm comes back empty, and says so", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    Object.assign(ctx.character, {
      createEmbeddedDocuments: () => Promise.resolve([]),
    });

    // Act
    await ctx.rest("long");

    // Assert
    expect(lastCard(ctx.world)).toContain("museum.restFailed");
    expect(studyOf(ctx)).toMatchObject({ days: 7 });
  });

  it("gives nothing for a study whose Museum is gone", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    await ctx.facility.delete();

    // Act
    await ctx.rest("long");

    // Assert
    expect(charms(ctx.character)).toEqual([]);
    expect(lastCard(ctx.world)).not.toContain("rests.card.charm");
    expect(lastCard(ctx.world)).not.toContain("museum.rest");
  });

  it("waits while the Museum is shut", async () => {
    // Arrange
    const ctx = await setup();
    await studied(ctx);
    await ctx.facility.update({ "system.disabled": true });

    // Act
    await ctx.rest("long");

    // Assert
    expect(charms(ctx.character)).toEqual([]);
    expect(studyOf(ctx)).toMatchObject({ days: 7 });
  });
});
