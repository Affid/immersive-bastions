import { describe, expect, it, vi } from "vitest";
import {
  castCircleSpell,
  type CastDeps,
} from "../../src/foundry/circle-cast.ts";
import { readLedger } from "../../src/foundry/flags.ts";
import type { Caller } from "../../src/foundry/gm-handlers.ts";
import { refused } from "../../src/foundry/gm-request.ts";
import type { PackReach } from "../../src/foundry/live-packs.ts";
import type { SpellList } from "../../src/foundry/live-spells.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeItem,
  fakeWorld,
  type FakeActor,
} from "../fakes.ts";
import { DELETED } from "../deletion-stand-in.ts";

const M = "immersive-bastions";
const T = `${M}.circle`;
const CIRCLE = "circleRoom000001";
const OTHER = "circleRoom000002";
const PLAYER: Caller = { id: "player1", isGM: false };
const GM: Caller = { id: "gm1", isGM: true };

interface Card {
  readonly speaker: { readonly actor: string; readonly alias: string };
  readonly whisper: readonly string[];
  readonly content: string;
}

interface Options {
  readonly level?: number;
  readonly hero?: number;
  readonly purse?: number;
  readonly away?: boolean;
  readonly awayPaysFromPurse?: boolean;
  /** Null: the world has no Wizard list. */
  readonly listed?: boolean | null;
  readonly materials?: object;
  readonly spellLevel?: number;
  /** What the asker may do in the spell's pack; they see it by default. */
  readonly reach?: PackReach;
}

const PACK = "dnd5e.spells";

const circleSystem = {
  type: { value: "special", subtype: "teleportationCircle" },
  progress: { value: 0, max: null, order: "", paid: false },
  craft: { item: null, quantity: 1 },
  disabled: false,
};

/** The spell's data, as in a compendium pack. */
function spellData(options: Options) {
  return {
    name: "Fire {ball} <i>",
    type: "spell",
    system: {
      level: options.spellLevel ?? 3,
      identifier: "fireball",
      materials: options.materials ?? {
        value: "a ruby worth 150 gp",
        consumed: false,
        cost: 0,
      },
    },
  };
}

function spellOf(options: Options): FakeItem {
  return new FakeItem({ ...spellData(options), pack: PACK });
}

async function setup(options: Options = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  character.system.details = { level: options.level ?? 9 };
  await character.update({ "system.currency.gp": options.hero ?? 0 });
  character.addItem({
    _id: CIRCLE,
    name: "Circle <b>",
    type: "facility",
    system: circleSystem,
  });
  const bastion = await ensureStorage(world, character);
  await bastion.update({
    "system.currency": { pp: 0, gp: options.purse ?? 0, ep: 0, sp: 0, cp: 0 },
  });
  await bastion.setFlag(M, "visits", {
    [CIRCLE]: { daysLeft: 9 },
    [OTHER]: { daysLeft: 4 },
  });
  if (options.away)
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: true });
  const spell = spellOf(options);
  world.documents.set(spell.uuid, spell);
  const has = vi.fn((s: object) => s === spell && options.listed !== false);
  const list: SpellList = { has, identifiers: new Set<string>() };
  const deps: CastDeps = {
    port: world.port,
    settings: () => ({
      ...DEFAULT_SETTINGS,
      awayPaysFromPurse: options.awayPaysFromPurse ?? true,
    }),
    recipients: () => ["gm1", "player1"],
    wizardList: vi.fn(() =>
      Promise.resolve(options.listed === null ? undefined : list),
    ),
    packAccess: vi.fn(() => options.reach ?? "see"),
  };
  return { world, character, facility, bastion, spell, list, has, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function cast(ctx: Ctx, raw: object = {}, caller: Caller = PLAYER) {
  const request = { facilityId: CIRCLE, spellUuid: ctx.spell.uuid, ...raw };
  return castCircleSpell(
    { character: ctx.character, bastion: ctx.bastion },
    request,
    caller,
    ctx.deps,
  );
}

const said = (value: string) => ({ ok: true, value });
const visitsOf = (bastion: FakeActor) => bastion.getFlag(M, "visits");
const cards = (ctx: Ctx) => ctx.world.messages as Card[];

describe("castCircleSpell: refusals", () => {
  it("refuses a malformed request", async () => {
    const ctx = await setup();
    const odd: readonly object[] = [
      { facilityId: 5 },
      { facilityId: "x".repeat(65) },
      { facilityId: "a.b" },
      { spellUuid: null },
      { spellUuid: `Item.${"x".repeat(300)}` },
      { spellUuid: "Item.a b" },
    ];

    for (const raw of odd)
      await expect(cast(ctx, raw)).resolves.toEqual(refused("malformed"));
    await expect(
      castCircleSpell(
        { character: ctx.character, bastion: ctx.bastion },
        null,
        PLAYER,
        ctx.deps,
      ),
    ).resolves.toEqual(refused("malformed"));
  });

  it("refuses a room that isn't the character's Teleportation Circle", async () => {
    const ctx = await setup();

    await expect(cast(ctx, { facilityId: "nope" })).resolves.toEqual(
      refused("missing"),
    );
    await expect(cast(ctx, { facilityId: ctx.facility.id })).resolves.toEqual(
      refused("missing"),
    );
  });

  it("says when no caster visits the room", async () => {
    const ctx = await setup();
    await ctx.bastion.unsetFlag(M, `visits.${CIRCLE}`);

    await expect(cast(ctx)).resolves.toEqual(said("no-visit"));
    expect(ctx.world.messages).toHaveLength(0);
  });

  it("refuses an owner who is away, but not a GM", async () => {
    const ctx = await setup({ away: true, purse: 500 });

    await expect(cast(ctx)).resolves.toEqual(said("away"));
    expect(visitsOf(ctx.bastion)).toHaveProperty(CIRCLE);
    await expect(cast(ctx, {}, GM)).resolves.toEqual(said("cast"));
  });

  it("refuses what isn't a spell", async () => {
    // Arrange: a missing entry, a weapon, and an actor posing as a spell
    const ctx = await setup();
    const weapon = new FakeItem({ name: "Sword", type: "weapon", pack: PACK });
    ctx.world.documents.set(weapon.uuid, weapon);
    const actor = { documentName: "Actor", type: "spell", system: {} };
    const posing = "Compendium.dnd5e.monsters.Actor.posing";
    ctx.world.documents.set(posing, actor);
    const missing = `Compendium.${PACK}.Item.nope`;

    // Act and Assert
    for (const spellUuid of [missing, weapon.uuid, posing])
      await expect(cast(ctx, { spellUuid })).resolves.toEqual(
        said("not-spell"),
      );
    expect(ctx.deps.wizardList).not.toHaveBeenCalled();
  });

  it("refuses a spell embedded on the asker's character", async () => {
    const ctx = await setup({ purse: 500 });
    const own = ctx.character.addItem(spellData({ spellLevel: 9 }));
    ctx.world.documents.set(own.uuid, own);

    await expect(cast(ctx, { spellUuid: own.uuid })).resolves.toEqual(
      said("source"),
    );
    expect(visitsOf(ctx.bastion)).toHaveProperty(CIRCLE);
    expect(ctx.world.messages).toHaveLength(0);
  });

  it("refuses a spell inside a compendium actor", async () => {
    // Arrange: a pack's actor carries a spell of its own
    const ctx = await setup({ purse: 500 });
    const inside = new FakeItem({ ...spellData({}), pack: "world.heroes" });
    inside.parent = ctx.character;
    const uuid = "Compendium.world.heroes.Actor.hero1.Item.spell1";
    ctx.world.documents.set(uuid, inside);

    // Act and Assert
    await expect(cast(ctx, { spellUuid: uuid })).resolves.toEqual(
      said("source"),
    );
  });

  it("refuses a world item, even behind a compendium uuid", async () => {
    // Arrange
    const ctx = await setup({ purse: 500 });
    const loose = new FakeItem(spellData({}));
    ctx.world.documents.set(loose.uuid, loose);
    const forged = `Compendium.${PACK}.Item.forged`;
    ctx.world.documents.set(forged, loose);

    // Act and Assert
    for (const spellUuid of [loose.uuid, forged])
      await expect(cast(ctx, { spellUuid })).resolves.toEqual(said("source"));
    expect(ctx.deps.wizardList).not.toHaveBeenCalled();
  });

  it("refuses a spell from a pack the asker owns or can't see", async () => {
    const owns = await setup({ reach: "own", purse: 500 });
    const blind = await setup({ reach: "none", purse: 500 });

    await expect(cast(owns)).resolves.toEqual(said("source"));
    await expect(cast(blind)).resolves.toEqual(said("source"));
    expect(owns.deps.packAccess).toHaveBeenCalledWith(PACK, PLAYER.id);
    expect(visitsOf(owns.bastion)).toHaveProperty(CIRCLE);
  });

  it("takes a spell from a pack the asker sees but can't change", async () => {
    const ctx = await setup({ reach: "see", purse: 500 });

    await expect(cast(ctx)).resolves.toEqual(said("cast"));
    expect(ctx.deps.packAccess).toHaveBeenCalledWith(PACK, PLAYER.id);
  });

  it("lets a GM ask from any pack, though a GM owns them all", async () => {
    const ctx = await setup({ reach: "own", purse: 500 });

    await expect(cast(ctx, {}, GM)).resolves.toEqual(said("cast"));
    expect(ctx.deps.packAccess).not.toHaveBeenCalled();
  });

  it("refuses a spell above the owner's level cap", async () => {
    const low = await setup({ spellLevel: 5, purse: 500 });
    const high = await setup({ spellLevel: 5, level: 17, purse: 500 });

    await expect(cast(low)).resolves.toEqual(said("level"));
    await expect(cast(high)).resolves.toEqual(said("cast"));
  });

  it("refuses a spell off the Wizard list, but takes a matching identifier", async () => {
    const ctx = await setup({ listed: false, purse: 500 });

    await expect(cast(ctx)).resolves.toEqual(said("list"));
    (ctx.list.identifiers as Set<string>).add("fireball");
    await expect(cast(ctx)).resolves.toEqual(said("cast"));
  });

  it("refuses when the purse and the owner's coins fall short, changing nothing", async () => {
    // Arrange
    const ctx = await setup({ purse: 100, hero: 49 });
    const updates = ctx.bastion.updates.length;

    // Act
    const answer = await cast(ctx);

    // Assert
    expect(answer).toEqual(said("short"));
    expect(ctx.bastion.updates).toHaveLength(updates);
    expect(ctx.character.system.currency).toMatchObject({ gp: 49 });
    expect(visitsOf(ctx.bastion)).toHaveProperty(CIRCLE);
    expect(ctx.world.messages).toHaveLength(0);
  });
});

describe("castCircleSpell: paying and casting", () => {
  it("pays from the purse first, then the owner's coins, the entry with the purse", async () => {
    // Arrange
    const ctx = await setup({ purse: 100, hero: 100 });

    // Act
    const answer = await cast(ctx);

    // Assert
    expect(answer).toEqual(said("cast"));
    expect(ctx.bastion.system.currency).toMatchObject({ gp: 0 });
    expect(ctx.character.system.currency).toMatchObject({ gp: 50 });
    const [entry] = Object.values(readLedger(ctx.bastion));
    expect(entry).toEqual({
      id: expect.any(String) as string,
      facilityId: CIRCLE,
      source: "service",
      amountGp: 150,
      status: "paid",
      createdAt: 1000,
      resolvedAt: 1000,
      payerUuid: ctx.character.uuid,
    });
    const last = ctx.bastion.updates.at(-1) ?? {};
    expect(Object.keys(last).sort()).toEqual([
      `flags.${M}.ledger.${entry?.id ?? ""}`,
      `flags.${M}.visits.${CIRCLE}`,
      "system.currency",
    ]);
    expect(last[`flags.${M}.visits.${CIRCLE}`]).toBe(DELETED);
  });

  it("pays from the purse only for a GM while the owner is away", async () => {
    const ctx = await setup({ away: true, purse: 200, hero: 500 });

    await expect(cast(ctx, {}, GM)).resolves.toEqual(said("cast"));

    expect(ctx.bastion.system.currency).toMatchObject({ gp: 50 });
    expect(ctx.character.system.currency).toMatchObject({ gp: 500 });
  });

  it("says the purse is short when only the purse may pay", async () => {
    const ctx = await setup({ away: true, purse: 100, hero: 500 });

    await expect(cast(ctx, {}, GM)).resolves.toEqual(said("short-away"));
    expect(ctx.character.system.currency).toMatchObject({ gp: 500 });
    expect(visitsOf(ctx.bastion)).toHaveProperty(CIRCLE);
  });

  it("ends the visit and tells the owners and the GMs on a card", async () => {
    // Arrange
    const ctx = await setup({ purse: 500 });

    // Act
    await cast(ctx);

    // Assert
    expect(visitsOf(ctx.bastion)).toEqual({ [OTHER]: { daysLeft: 4 } });
    const [card] = cards(ctx);
    expect(card?.whisper).toEqual(["gm1", "player1"]);
    expect(card?.speaker).toEqual({
      actor: ctx.character.id,
      alias: "Circle <b>",
    });
    const content = card?.content ?? "";
    expect(content).toContain(`${T}.cast`);
    expect(content).toContain(
      `&quot;spell&quot;:&quot;@UUID[${ctx.spell.uuid}]{Fire ball &lt;i&gt;}&quot;`,
    );
    expect(content).toContain("&quot;level&quot;:&quot;3&quot;");
    expect(content).toContain("&quot;owner&quot;:&quot;Hero&quot;");
    expect(content).toContain("&quot;room&quot;:&quot;Circle &lt;b&gt;&quot;");
    expect(content).toContain(`${T}.paid`);
    expect(content).toContain("&quot;gold&quot;:&quot;150&quot;");
    expect(content).not.toContain(`${T}.noList`);
  });

  it("casts a spell without costly components for nothing, with no entry", async () => {
    // Arrange
    const ctx = await setup({ materials: { value: "a feather", cost: 0 } });

    // Act
    const answer = await cast(ctx);

    // Assert
    expect(answer).toEqual(said("cast"));
    expect(readLedger(ctx.bastion)).toEqual({});
    expect(visitsOf(ctx.bastion)).toEqual({ [OTHER]: { daysLeft: 4 } });
    expect(cards(ctx)[0]?.content).toContain(`${T}.free`);
  });

  it("checks the level alone in a world without a Wizard list, and says so", async () => {
    const ctx = await setup({ listed: null, purse: 500 });

    await expect(cast(ctx)).resolves.toEqual(said("cast"));

    expect(ctx.has).not.toHaveBeenCalled();
    expect(cards(ctx)[0]?.content).toContain(`${T}.noList`);
  });
});

describe("castCircleSpell: names in the card", () => {
  it("puts no enricher syntax from users' names in it, but keeps the spell's link", async () => {
    // Arrange
    const ctx = await setup({ purse: 500 });
    ctx.character.name = "Hero [[/r 1d20]]";
    await ctx.character.items
      .get(CIRCLE)
      ?.update({ name: "Circle @Embed[Actor.x]{y}" });
    ctx.spell.name = "@UUID[Actor.a]{Boss} Bolt";

    // Act
    await cast(ctx);

    // Assert
    const [card] = cards(ctx);
    const content = card?.content ?? "";
    expect(content).toContain(`@UUID[${ctx.spell.uuid}]{UUIDActor.aBoss Bolt}`);
    expect(content.split("@")).toHaveLength(2);
    expect(content).not.toContain("[[");
    expect(content).toContain("Hero /r 1d20");
    expect(content).toContain("Circle EmbedActor.xy");
    expect(card?.speaker.alias).toBe("Circle EmbedActor.xy");
  });
});
