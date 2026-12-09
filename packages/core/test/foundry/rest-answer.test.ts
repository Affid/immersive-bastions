import { describe, expect, it } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { answerRest } from "../../src/foundry/rest-answer.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeActor,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const PLAYER = { id: "player1", isGM: false };

interface RiteEffect {
  readonly id: string;
  disabled: boolean;
  getFlag(scope: string, key: string): unknown;
}

function riteEffect(kind: string, ownerUuid: string): RiteEffect {
  return {
    id: `e${kind}`,
    disabled: false,
    getFlag: (scope, key) =>
      scope === M && key === "rite"
        ? { kind, ownerUuid, facilityId: "f1" }
        : undefined,
  };
}

function withRestState(actor: FakeActor, effects: RiteEffect[] = []): void {
  Object.assign(actor.system, {
    attributes: { inspiration: false, hp: { value: 50, max: 80, temp: 0 } },
    spells: {
      spell1: { value: 1, max: 4 },
      spell3: { value: 1, max: 3 },
      spell6: { value: 0, max: 1 },
    },
  });
  Object.assign(actor, { effects });
}

async function setup(subtypes: readonly string[] = []) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "arcaneStudy");
  for (const subtype of subtypes)
    character.addItem({
      name: subtype,
      type: "facility",
      system: {
        type: { value: "special", subtype },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
  withRestState(character);
  const bastion = await ensureStorage(world, character);
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    gm: memoryGmState(),
    picks: {},
  };
  const rest = (
    kind: "short" | "long",
    atBastion: boolean | null = true,
    slot: number | null = null,
    who: FakeActor = character,
  ) =>
    answerRest(
      who,
      { characterUuid: who.uuid, action: "rest", kind, atBastion, slot },
      PLAYER,
      deps,
    );
  return { world, character, facility, bastion, deps, rest };
}

const charmNames = (actor: FakeActor): string[] =>
  actor.items.all.filter((i) => i.type === "feat").map((i) => i.name);

const lastCard = (world: FakeWorld): string =>
  (world.messages.at(-1) as { content?: string } | undefined)?.content ?? "";

describe("answerRest, long rests", () => {
  it("gives the owner each charm room's charm, once, with a card", async () => {
    // Arrange
    const ctx = await setup(["sanctuary"]);

    // Act
    const first = await ctx.rest("long");
    const again = await ctx.rest("long");

    // Assert
    expect(first).toEqual({ ok: true, value: "rested" });
    expect(again).toEqual({ ok: true, value: "rested" });
    expect(charmNames(ctx.character)).toEqual([
      `${M}.rests.charm.arcaneStudy.name`,
      `${M}.rests.charm.sanctuary.name`,
    ]);
    expect(ctx.world.messages).toHaveLength(1);
    expect(lastCard(ctx.world)).toContain(`${M}.rests.card.charm`);
  });

  it("gives no Arcane Study charm for a Cult of the Dragon Archive", async () => {
    // Arrange: the room carries the Arcane Study's subtype and the book's identifier
    const ctx = await setup(["sanctuary"]);
    await ctx.facility.update({
      system: { identifier: "cult-of-the-dragon-archive" },
    });

    // Act
    await ctx.rest("long");

    // Assert
    expect(charmNames(ctx.character)).toEqual([
      `${M}.rests.charm.sanctuary.name`,
    ]);
  });

  it("gives nothing for a rest away from the bastion", async () => {
    const ctx = await setup();
    await ctx.rest("long", false);
    expect(charmNames(ctx.character)).toEqual([]);
    expect(ctx.world.messages).toEqual([]);
  });

  it("gives nothing to an owner marked away, whatever the box says", async () => {
    const ctx = await setup();
    await ctx.bastion.setFlag(M, "presence", {
      away: true,
      canCommunicate: false,
    });
    await ctx.rest("long", true);
    expect(charmNames(ctx.character)).toEqual([]);
  });

  it("follows presence for a rest without the dialog", async () => {
    const ctx = await setup();
    await ctx.rest("long", null);
    expect(charmNames(ctx.character)).toHaveLength(1);
  });

  it("gives nothing from a shut room", async () => {
    const ctx = await setup();
    await ctx.facility.update({ system: { disabled: true } });
    await ctx.rest("long");
    expect(charmNames(ctx.character)).toEqual([]);
  });
});

describe("answerRest, short rests", () => {
  it("gives the Workshop's inspiration and the Sacristy's slot once per long rest", async () => {
    // Arrange
    const ctx = await setup(["workshop", "sacristy"]);

    // Act
    await ctx.rest("short", true, 1);
    const spells = structuredClone(ctx.character.system.spells);
    const inspired = (
      ctx.character.system.attributes as { inspiration: boolean }
    ).inspiration;
    await ctx.character.update({
      system: { attributes: { inspiration: false } },
    });
    await ctx.rest("short", true, 3);
    const afterSecond = structuredClone(ctx.character.system.spells);
    await ctx.rest("long");
    await ctx.rest("short", true, 3);

    // Assert
    expect(inspired).toBe(true);
    expect(spells).toMatchObject({
      spell1: { value: 2 },
      spell3: { value: 1 },
    });
    expect(afterSecond).toEqual(spells);
    expect(ctx.character.system.spells).toMatchObject({ spell3: { value: 2 } });
    expect(ctx.bastion.getFlag(M, "restMarks")).toEqual({
      workshop: true,
      sacristy: true,
    });
  });

  it("takes the highest spent slot when the pick isn't spent", async () => {
    const ctx = await setup(["sacristy"]);
    await ctx.rest("short", true, 2);
    expect(ctx.character.system.spells).toMatchObject({
      spell1: { value: 1 },
      spell3: { value: 2 },
    });
  });
});

describe("answerRest, rites", () => {
  it("gives temp HP equal to the owner's level at a long rest, anywhere", async () => {
    // Arrange
    const ctx = await setup();
    const friend = new FakeActor({ name: "Friend", type: "character" });
    ctx.world.actors.push(friend);
    ctx.world.documents.set(ctx.character.uuid, ctx.character);
    withRestState(friend, [riteEffect("rites", ctx.character.uuid)]);

    // Act
    await ctx.rest("short", false, null, friend);
    const afterShort = structuredClone(friend.system.attributes);
    await ctx.rest("long", false, null, friend);

    // Assert
    expect(afterShort).toMatchObject({ hp: { temp: 0 } });
    expect(friend.system.attributes).toMatchObject({ hp: { temp: 9 } });
    expect(lastCard(ctx.world)).toContain(`${M}.rests.card.temp`);
  });

  it("gives the Demiplane's 5 x level only at the bastion, never lowering temp HP", async () => {
    const ctx = await setup();
    ctx.world.documents.set(ctx.character.uuid, ctx.character);
    withRestState(ctx.character, [
      riteEffect("resilience", ctx.character.uuid),
    ]);
    await ctx.rest("long", false);
    const away = structuredClone(ctx.character.system.attributes);
    await ctx.rest("long", true);
    const home = structuredClone(ctx.character.system.attributes);
    await ctx.character.update({
      system: { attributes: { hp: { temp: 60 } } },
    });
    await ctx.rest("long", true);
    expect(away).toMatchObject({ hp: { temp: 0 } });
    expect(home).toMatchObject({ hp: { temp: 45 } });
    expect(ctx.character.system.attributes).toMatchObject({ hp: { temp: 60 } });
  });

  it("ignores an expired rite", async () => {
    const ctx = await setup();
    ctx.world.documents.set(ctx.character.uuid, ctx.character);
    const effect = Object.assign(riteEffect("rites", ctx.character.uuid), {
      duration: { expired: true },
    });
    withRestState(ctx.character, [effect]);
    await ctx.rest("long", false);
    expect(ctx.character.system.attributes).toMatchObject({ hp: { temp: 0 } });
  });

  it("ignores a disabled rite", async () => {
    const ctx = await setup();
    ctx.world.documents.set(ctx.character.uuid, ctx.character);
    const effect = riteEffect("rites", ctx.character.uuid);
    effect.disabled = true;
    withRestState(ctx.character, [effect]);
    await ctx.rest("long", false);
    expect(ctx.character.system.attributes).toMatchObject({ hp: { temp: 0 } });
  });
});

describe("answerRest, the Zhentarim Travel Station", () => {
  async function withStation(disabled = false) {
    const ctx = await setup();
    await ctx.facility.update({ system: { disabled: true } });
    ctx.character.addItem({
      name: "Station",
      type: "facility",
      system: {
        type: { value: "special", subtype: "" },
        identifier: "zhentarim-travel-station",
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled,
      },
    });
    return ctx;
  }

  it("adds the travel pace line to a long rest's card at the bastion", async () => {
    // Arrange
    const ctx = await withStation();

    // Act
    await ctx.rest("long");

    // Assert
    expect(ctx.world.messages).toHaveLength(1);
    expect(lastCard(ctx.world)).toContain(`${M}.rests.card.pace`);
  });

  it("says nothing after a short rest, away, or from a shut station", async () => {
    // Arrange
    const ctx = await withStation();
    const shut = await withStation(true);

    // Act
    await ctx.rest("short");
    await ctx.rest("long", false);
    await shut.rest("long");

    // Assert
    expect(ctx.world.messages).toEqual([]);
    expect(shut.world.messages).toEqual([]);
  });
});

describe("answerRest, no card when nothing comes", () => {
  it("answers rested and posts nothing", async () => {
    const ctx = await setup();
    const answer = await ctx.rest("short");
    expect(answer).toEqual({ ok: true, value: "rested" });
    expect(ctx.world.messages).toEqual([]);
  });
});

describe("a long rest with a Lords' Alliance Noble Residence", () => {
  async function withResidence(
    progress = { value: 0, max: null as number | null, order: "" },
  ) {
    const ctx = await setup();
    await ctx.facility.update({ system: { disabled: true } });
    ctx.character.addItem({
      name: "Residence",
      type: "facility",
      system: {
        type: { value: "special", subtype: "" },
        identifier: "lords-alliance-noble-residence",
        progress: { ...progress, paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
      },
    });
    return ctx;
  }

  it("gives the owner Heroic Inspiration, with a line naming the room", async () => {
    // Arrange
    const ctx = await withResidence();

    // Act
    await ctx.rest("long");

    // Assert
    expect(ctx.character.system).toMatchObject({
      attributes: { inspiration: true },
    });
    expect(lastCard(ctx.world)).toContain(`${M}.rests.card.noble`);
  });

  it("gives none while the residence's Recruit runs", async () => {
    // Arrange
    const ctx = await withResidence({ value: 7, max: 14, order: "recruit" });

    // Act
    await ctx.rest("long");

    // Assert
    expect(ctx.character.system).toMatchObject({
      attributes: { inspiration: false },
    });
    expect(ctx.world.messages).toEqual([]);
  });
});

describe("answerRest, the Artificer's Forge", () => {
  async function withForge(forge: Record<string, unknown> = {}) {
    // Arrange: the Forge carries the Workshop's subtype and the book's identifier
    const ctx = await setup();
    ctx.character.addItem({
      name: "Artificer's Forge",
      type: "facility",
      system: {
        type: { value: "special", subtype: "workshop" },
        identifier: "artificers-forge",
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
        disabled: false,
        ...forge,
      },
    });
    const wand = ctx.character.addItem({
      name: "Wand of [[Magic]] Missiles",
      type: "consumable",
    });
    const rest = (charged: readonly string[], atBastion = true) =>
      answerRest(
        ctx.character,
        {
          characterUuid: ctx.character.uuid,
          action: "rest",
          kind: "short",
          atBastion,
          slot: null,
          charged,
        },
        PLAYER,
        ctx.deps,
      );
    return { ...ctx, wand, rest };
  }

  it("names the items given one more charge on the rest card", async () => {
    // Arrange
    const ctx = await withForge();

    // Act
    await ctx.rest([ctx.wand.id, "gone1"]);

    // Assert
    const card = lastCard(ctx.world);
    expect(card).toContain(`${M}.rests.card.forge`);
    expect(card).toContain("Wand of Magic Missiles");
    expect(card).not.toContain("gone1");
    expect(card).not.toContain(`${M}.rests.card.inspiration`);
  });

  it("names none away from the bastion, with a shut Forge or no known item", async () => {
    // Arrange
    const home = await withForge();
    const shut = await withForge({ disabled: true });

    // Act
    await home.rest([home.wand.id], false);
    await home.rest(["gone1"]);
    await shut.rest([shut.wand.id]);

    // Assert
    expect(home.world.messages).toEqual([]);
    expect(shut.world.messages).toEqual([]);
  });
});
