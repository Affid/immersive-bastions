import { describe, expect, it, vi } from "vitest";
import { createEntry, transition } from "../../src/domain/ledger.ts";
import { readLedger } from "../../src/foundry/flags.ts";
import type { Prepared } from "../../src/foundry/gm-handlers.ts";
import {
  readRecordPayload,
  recordAction,
  type RecordDeps,
  type RecordResult,
} from "../../src/foundry/gm-record.ts";
import { refused, type GmAnswer } from "../../src/foundry/gm-request.ts";
import type { CostLookups } from "../../src/foundry/order-facts.ts";
import {
  awaitsPayment,
  holdOf,
  orderRecordOf,
} from "../../src/foundry/room-store.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import { recordOf } from "../../src/foundry/order-records.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  characterWithFacility,
  coldCompendium,
  ensureStorage,
  FakeActor,
  FakeItem,
  fakeWorld,
  removeActor,
} from "../fakes.ts";

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.items.Item.sword";
const PLAYER = { id: "player1", isGM: false };
const GM = { id: "gm1", isGM: true };

interface Options {
  readonly settings?: Partial<ModuleSettings>;
  readonly gp?: number;
  readonly system?: object;
  readonly card?: object;
  readonly subtype?: string;
}

async function setup(options: Options = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(
    world,
    options.subtype ?? "smithy",
    {
      progress: { value: 0, max: 1, order: "craft", paid: false },
      craft: { item: SWORD, quantity: 1 },
      size: "roomy",
      ...options.system,
    },
  );
  world.documents.set(character.uuid, character);
  world.documents.set(SWORD, {
    type: "weapon",
    system: {
      rarity: "uncommon",
      properties: ["mgc"],
      type: { value: "simpleM" },
    },
  });
  await character.update({ "system.currency.gp": options.gp ?? 0 });
  const bastion = await ensureStorage(world, character);
  const card = Object.assign(
    new FakeItem({
      name: "card",
      type: "bastionOrder",
      system: { order: "craft", costs: { gold: 0, days: 1 }, ...options.card },
    }),
    { speaker: { actor: character.id }, author: { id: "player1" } },
  );
  const craftCost = vi.fn(() => Promise.resolve({ gold: 200, days: 10 }));
  const lookups: CostLookups = {
    craftCost,
    livestockWorth: () => Promise.resolve(40),
    facilitySizes: () => [
      { key: "cramped", days: 20, gold: 500 },
      { key: "roomy", days: 45, gold: 1000 },
      { key: "vast", days: 125, gold: 3000 },
    ],
    orderDays: () => undefined,
  };
  const deps: RecordDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...options.settings }),
    messages: () => [card],
    isGM: () => true,
    canManage: () => true,
    onError: vi.fn(),
    gmIds: () => ["gm1"],
    gm: memoryGmState(),
    lookups,
    categoryOf: () => "armaments",
    userOwns: (userId, actor) => actor.ownership[userId] === 3,
    message: (id) => (id === card.id ? card : undefined),
  };
  const payload = {
    characterUuid: character.uuid,
    facilityId: facility.id,
    messageId: card.id,
    buyBaseItem: false,
    replay: false,
  };
  return {
    world,
    character,
    facility,
    bastion,
    card,
    deps,
    payload,
    craftCost,
  };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function record(
  ctx: Ctx,
  caller = PLAYER,
  payload: unknown = ctx.payload,
): Promise<GmAnswer> {
  const prepared = recordAction(ctx.deps)(payload, caller);
  return "run" in prepared ? prepared.run() : prepared;
}

const valueOf = (answer: GmAnswer): RecordResult => {
  if (!answer.ok) throw new Error(`refused: ${answer.code}`);
  return answer.value as RecordResult;
};

describe("readRecordPayload", () => {
  it("reads a request and drops anything else", () => {
    const raw = {
      characterUuid: "Actor.abc",
      facilityId: "f1",
      messageId: "m1",
      buyBaseItem: true,
      extra: 1,
    };
    expect(readRecordPayload(raw)).toEqual({
      characterUuid: "Actor.abc",
      facilityId: "f1",
      messageId: "m1",
      buyBaseItem: true,
      replay: false,
    });
  });

  it.each([
    null,
    { characterUuid: "Scene.x", facilityId: "f", messageId: "m" },
    { characterUuid: "Actor.a", facilityId: "f.1", messageId: "m" },
    { characterUuid: "Actor.a", facilityId: "f" },
  ])("refuses %j", (raw) => {
    expect(readRecordPayload(raw)).toBeUndefined();
  });
});

describe("recording a player's order", () => {
  it("charges the rules' cost and days, whatever was typed", async () => {
    const ctx = await setup({ gp: 500 });
    const result = valueOf(await record(ctx));
    expect(result).toEqual({
      status: "paid",
      costGp: 200,
      days: 10,
      corrected: true,
      purseOnly: false,
    });
    expect(ctx.facility.system.progress).toMatchObject({ max: 10 });
    expect(ctx.card.system.costs).toMatchObject({ gold: 200, days: 10 });
    expect(ctx.card.getFlag(M, "recorded")).toBe(true);
    expect(ctx.character.system.currency).toMatchObject({ gp: 300 });
    const [entry] = Object.values(readLedger(ctx.bastion));
    expect(entry).toMatchObject({ amountGp: 200, status: "paid" });
    expect(ctx.card.getFlag(M, "ledgerId")).toBe(entry?.id);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      order: "craft",
      craftItem: SWORD,
      days: 10,
      costGp: 200,
      entryId: entry?.id,
      by: "player1",
    });
  });

  it("records a compendium craft its client hasn't loaded yet", async () => {
    // Arrange: the GM's client has only the bare index entry of the sword
    const ctx = await setup({ gp: 500 });
    ctx.deps = { ...ctx.deps, port: coldCompendium(ctx.world.port, SWORD) };
    // Act
    const result = valueOf(await record(ctx));
    // Assert: paid at the rules' price, the room kept
    expect(result.status).toBe("paid");
    expect(ctx.facility.system.craft).toMatchObject({ item: SWORD });
  });

  it("asks dnd5e for the cost with the base item as chosen", async () => {
    const ctx = await setup({ gp: 500 });
    await record(ctx, PLAYER, { ...ctx.payload, buyBaseItem: true });
    expect(ctx.craftCost).toHaveBeenCalledWith(SWORD, true);
  });

  it("leaves the room waiting when nobody can pay", async () => {
    const ctx = await setup();
    expect(valueOf(await record(ctx)).status).toBe("awaiting");
    expect(awaitsPayment(ctx.bastion, ctx.facility.id)).toBe(true);
  });

  it("defers the cost when it's paid on completion", async () => {
    const ctx = await setup({ settings: { paymentTiming: "completion" } });
    expect(valueOf(await record(ctx)).status).toBe("deferred");
    const [entry] = Object.values(readLedger(ctx.bastion));
    expect(entry?.status).toBe("locked");
  });

  it("records a free order without a ledger entry", async () => {
    const ctx = await setup({
      system: {
        progress: { value: 0, max: 7, order: "research", paid: false },
      },
      card: { order: "research", costs: { gold: 90, days: 7 } },
    });
    const result = valueOf(await record(ctx));
    expect(result).toMatchObject({
      status: "free",
      costGp: 0,
      corrected: true,
    });
    expect(readLedger(ctx.bastion)).toEqual({});
    expect(ctx.card.system.costs).toMatchObject({ gold: 0 });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.entryId).toBeNull();
  });

  it("charges Inner Peace when a Meditation Chamber's Empower order is recorded", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "meditationChamber",
      system: { progress: { value: 0, max: 7, order: "empower", paid: false } },
      card: { order: "empower", costs: { gold: 0, days: 7 } },
    });

    // Act
    await record(ctx);

    // Assert
    expect(ctx.bastion.getFlag(M, "innerPeace")).toBe(true);
  });

  it("charges no Inner Peace for another room's order", async () => {
    // Arrange
    const ctx = await setup({
      system: { progress: { value: 0, max: 7, order: "empower", paid: false } },
      card: { order: "empower", costs: { gold: 0, days: 7 } },
    });

    // Act
    await record(ctx);

    // Assert
    expect(ctx.bastion.getFlag(M, "innerPeace")).toBeUndefined();
  });

  it("charges an instant enlarge without keeping a record", async () => {
    const ctx = await setup({
      gp: 5000,
      system: {
        progress: { value: 0, max: null, order: "", paid: false },
        size: "vast",
      },
      card: { order: "enlarge", costs: { gold: 0, days: 0 } },
    });
    const result = valueOf(await record(ctx));
    expect(result).toMatchObject({ status: "paid", costGp: 2000 });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("lowers a livestock sale to the creatures' worth", async () => {
    const ctx = await setup({
      system: {
        progress: { value: 0, max: 7, order: "trade", paid: false },
        trade: {
          pending: {
            operation: "sell",
            value: 9000,
            creatures: ["Actor.cow"],
            stocked: false,
          },
        },
      },
      card: { order: "trade", costs: { gold: 0, days: 7 } },
    });
    await record(ctx);
    expect(ctx.facility.system.trade).toMatchObject({
      pending: { value: 40 },
    });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.trade?.value).toBe(40);
  });

  it("leaves Fully Stock to the GM, at the typed price", async () => {
    const ctx = await setup({
      gp: 1000,
      system: {
        progress: { value: 0, max: 7, order: "trade", paid: false },
        trade: { pending: { operation: "buy", value: null, stocked: true } },
      },
      card: { order: "trade", costs: { gold: 150, days: 7 } },
    });
    const result = valueOf(await record(ctx));
    expect(result).toMatchObject({ status: "awaiting", costGp: 150 });
    expect(ctx.world.notices).toContainEqual(
      expect.objectContaining({
        level: "warn",
        message: expect.stringContaining("orders.unpriced") as string,
      }),
    );
  });
});

describe("a GM's own orders", () => {
  it("keep the numbers the GM typed", async () => {
    const ctx = await setup({ gp: 500, card: { costs: { gold: 5, days: 1 } } });
    const result = valueOf(await record(ctx, GM));
    expect(result).toMatchObject({ costGp: 5, days: 1, corrected: false });
    expect(ctx.facility.system.progress).toMatchObject({ max: 1 });
  });

  it("are priced by the rules when a run replays a plan", async () => {
    const ctx = await setup({ gp: 500, card: { costs: { gold: 5, days: 1 } } });
    const answer = await record(ctx, GM, { ...ctx.payload, replay: true });
    expect(valueOf(answer).costGp).toBe(200);
  });
});

describe("refusing a record", () => {
  it("refuses a malformed request", async () => {
    const ctx = await setup();
    expect(await record(ctx, PLAYER, { x: 1 })).toEqual(refused("malformed"));
  });

  it("refuses a player who doesn't own the character", async () => {
    const ctx = await setup();
    const other = { id: "player2", isGM: false };
    expect(await record(ctx, other)).toEqual(refused("forbidden"));
  });

  it("refuses another player's card", async () => {
    const ctx = await setup();
    Object.assign(ctx.card, { author: { id: "player2" } });
    expect(await record(ctx)).toEqual(refused("forbidden"));
  });

  it("refuses a card that isn't an order card of this character", async () => {
    const ctx = await setup();
    Object.assign(ctx.card, { speaker: { actor: "someone" } });
    expect(await record(ctx)).toEqual(refused("no-card"));
    const missing = { ...ctx.payload, messageId: "gone" };
    expect(await record(ctx, PLAYER, missing)).toEqual(refused("no-card"));
  });

  it("records one card once, even when asked twice at once", async () => {
    const ctx = await setup({ gp: 500 });
    const first = recordAction(ctx.deps)(ctx.payload, PLAYER) as Prepared;
    const second = recordAction(ctx.deps)(ctx.payload, PLAYER) as Prepared;
    await first.run();
    expect(await second.run()).toEqual(refused("recorded"));
    expect(Object.keys(readLedger(ctx.bastion))).toHaveLength(1);
  });

  it("queues under the character, as deliveries and the check do", async () => {
    const ctx = await setup();
    const prepared = recordAction(ctx.deps)(ctx.payload, PLAYER);
    expect("key" in prepared && prepared.key).toBe(ctx.character.uuid);
  });

  it("refuses a room that already has an open order entry", async () => {
    // Arrange: forged cards would each add an entry; the room has one
    const ctx = await setup({ gp: 500 });
    const open = createEntry({
      id: "e1",
      facilityId: ctx.facility.id,
      source: "order",
      order: "craft",
      amountGp: 200,
      status: "locked",
      createdAt: 1,
    });
    await ctx.bastion.setFlag(M, "ledger.e1", open);

    // Act and assert
    expect(await record(ctx)).toEqual(refused("busy"));
    expect(Object.keys(readLedger(ctx.bastion))).toEqual(["e1"]);
    expect(ctx.card.getFlag(M, "recorded")).toBeUndefined();
  });

  it("records past entries that are closed, another room's or upkeep", async () => {
    const ctx = await setup({ gp: 500 });
    const base = {
      facilityId: ctx.facility.id,
      source: "order" as const,
      amountGp: 5,
      createdAt: 1,
    };
    const paid = transition(
      createEntry({ ...base, id: "e1", status: "awaiting" }),
      "paid",
      2,
    );
    const other = createEntry({
      ...base,
      id: "e2",
      facilityId: "other",
      status: "awaiting",
    });
    const upkeep = createEntry({
      ...base,
      id: "e3",
      source: "upkeep",
      status: "awaiting",
    });
    await ctx.bastion.update({
      [`flags.${M}.ledger`]: { e1: paid, e2: other, e3: upkeep },
    });

    expect(valueOf(await record(ctx)).status).toBe("paid");
  });

  it("refuses when the room changed while the request waited", async () => {
    const ctx = await setup({ gp: 500 });
    const prepared = recordAction(ctx.deps)(ctx.payload, PLAYER);
    await ctx.facility.update({ "system.progress.order": "harvest" });

    const answer = "run" in prepared ? await prepared.run() : prepared;

    expect(answer).toEqual(refused("not-running"));
    expect(readLedger(ctx.bastion)).toEqual({});
  });

  it("refuses an order the room doesn't run", async () => {
    const ctx = await setup({ card: { order: "harvest" } });
    expect(await record(ctx)).toEqual(refused("not-running"));
  });

  it("refuses without a bastion, a facility or a character", async () => {
    const ctx = await setup();
    removeActor(ctx.world, ctx.bastion);
    expect(await record(ctx)).toEqual(refused("no-bastion"));
    const noRoom = { ...ctx.payload, facilityId: "gone" };
    expect(await record(ctx, PLAYER, noRoom)).toEqual(refused("missing"));
    const npc = new FakeActor({ name: "x", type: "npc" });
    ctx.world.documents.set(npc.uuid, npc);
    const notHero = { ...ctx.payload, characterUuid: npc.uuid };
    expect(await record(ctx, PLAYER, notHero)).toEqual(refused("missing"));
  });

  it("clears a craft the limits refuse", async () => {
    const ctx = await setup();
    ctx.world.documents.set(SWORD, {
      type: "weapon",
      system: { rarity: "legendary", properties: ["mgc"] },
    });
    expect(await record(ctx)).toEqual(refused("caps"));
    expect(ctx.facility.system.progress).toMatchObject({
      order: "",
      max: null,
    });
  });
});

describe("recording a Menagerie recruit", () => {
  const WOLF = "Compendium.dnd5e.monsters.Actor.wolf";

  async function menagerie(cr: number) {
    const ctx = await setup({
      gp: 5000,
      subtype: "menagerie",
      system: { progress: { value: 0, max: 7, order: "recruit", paid: false } },
      card: { order: "recruit", costs: { gold: 1, days: 7 } },
    });
    ctx.world.documents.set(WOLF, {
      type: "npc",
      name: "Wolf",
      system: { traits: { size: "med" }, details: { cr } },
    });
    await ctx.facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: WOLF,
      name: "Cheap Wolf",
      size: "tiny",
      cr: 0,
    });
    return ctx;
  }

  it("prices the creature by its source's challenge rating", async () => {
    const ctx = await menagerie(2);
    const result = valueOf(await record(ctx));
    expect(result.costGp).toBeGreaterThan(1);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.recruit).toEqual({
      kind: "creature",
      sourceUuid: WOLF,
      name: "Wolf",
      size: "med",
      cr: 2,
    });
  });

  it("clears the order when the source is beyond the rules", async () => {
    const ctx = await menagerie(9);
    expect(await record(ctx)).toEqual(refused("bad-recruit"));
    expect(ctx.facility.system.progress).toMatchObject({ order: "" });
  });
});

describe("recording a Construct Forge recruit", () => {
  const GUARDIAN = "Compendium.dnd5e.actors24.Actor.mmShieldGuardian";

  async function forge(card: { gold: number; days: number }) {
    const ctx = await setup({
      gp: 30000,
      subtype: "",
      system: {
        identifier: "construct-forge",
        progress: { value: 0, max: card.days, order: "recruit", paid: false },
      },
      card: { order: "recruit", costs: card },
    });
    ctx.world.documents.set(GUARDIAN, {
      type: "npc",
      name: "Shield Guardian",
      system: { traits: { size: "lg" }, details: { cr: 7 } },
    });
    await ctx.facility.setFlag(M, "recruit", {
      kind: "creature",
      sourceUuid: GUARDIAN,
      name: "Shield Guardian",
      size: "lg",
      cr: 7,
    });
    return ctx;
  }

  it("prices the construct at the list's gold, in exactly its days", async () => {
    // Arrange: the card says less, and longer
    const ctx = await forge({ gold: 1, days: 70 });

    // Act
    const result = valueOf(await record(ctx));

    // Assert
    expect(result).toMatchObject({ costGp: 25000, days: 63, corrected: true });
    expect(ctx.facility.system.progress).toMatchObject({ max: 63 });
  });

  it("keeps the numbers a GM typed for the GM's own order", async () => {
    // Arrange
    const ctx = await forge({ gold: 100, days: 10 });

    // Act
    const result = valueOf(await record(ctx, GM));

    // Assert
    expect(result).toMatchObject({ costGp: 100, days: 10, corrected: false });
  });
});

describe("recording research at a lore room", () => {
  const research = {
    system: { progress: { value: 0, max: 7, order: "research", paid: false } },
    card: { order: "research", costs: { gold: 0, days: 7 } },
  };

  it("copies the owner's note into the order record", async () => {
    // Arrange
    const ctx = await setup({ subtype: "library", ...research });
    await ctx.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "The {Crown} of Horns",
    });

    // Act
    await record(ctx);

    // Assert
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.note).toEqual({
      kind: "lore",
      topic: "The Crown of Horns",
    });
    // A later use without the question can't reuse it.
    expect(ctx.facility.getFlag(M, "researchNote")).toBeUndefined();
  });

  it("keeps no note of another room's kind, or for another room", async () => {
    // Arrange
    const library = await setup({ subtype: "library", ...research });
    await library.facility.setFlag(M, "researchNote", { kind: "trinket" });
    const smithy = await setup({ ...research });
    await smithy.facility.setFlag(M, "researchNote", {
      kind: "lore",
      topic: "Vecna",
    });

    // Act
    await record(library);
    await record(smithy);

    // Assert
    expect(
      orderRecordOf(library.bastion, library.facility.id)?.note,
    ).toBeNull();
    expect(orderRecordOf(smithy.bastion, smithy.facility.id)?.note).toBeNull();
  });
});

describe("recording the Noble Residence's Recruit", () => {
  it("copies the news into the order record", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "",
      system: {
        identifier: "lords-alliance-noble-residence",
        progress: { value: 0, max: 14, order: "recruit", paid: false },
      },
      card: { order: "recruit", costs: { gold: 0, days: 14 } },
    });
    const news = { kind: "news", who: "Zara", place: "Waterdeep" };
    await ctx.facility.setFlag(M, "researchNote", news);

    // Act
    await record(ctx);

    // Assert
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.note).toEqual(news);
    expect(ctx.facility.getFlag(M, "researchNote")).toBeUndefined();
  });
});

describe("recording a Training Area's Empower", () => {
  it("keeps the trainer as it was when the order was recorded", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "trainingArea",
      system: { progress: { value: 0, max: 7, order: "empower", paid: false } },
      card: { order: "empower", costs: { gold: 0, days: 7 } },
    });
    await ctx.facility.setFlag(M, "trainer", "skills");

    // Act
    await record(ctx);
    await ctx.facility.setFlag(M, "trainer", "weapon");

    // Assert
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.trainer).toBe("skills");
  });
});

describe("recording a Gaming Hall's trade", () => {
  it("costs nothing and clears a Fully Stock deal", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "gamingHall",
      system: {
        progress: { value: 0, max: 7, order: "trade", paid: false },
        trade: {
          stock: { max: 0, value: 0, stocked: false },
          creatures: { max: 0, value: [] },
          profit: 0,
          pending: {
            operation: "buy",
            stocked: true,
            value: null,
            creatures: [],
          },
        },
      },
      card: { order: "trade", costs: { gold: 300, days: 7 } },
    });

    // Act
    const result = valueOf(await record(ctx));

    // Assert
    expect(result.status).toBe("free");
    expect(result.costGp).toBe(0);
    expect(ctx.facility.system.trade).toMatchObject({
      pending: { operation: null, stocked: false },
    });
    expect(readLedger(ctx.bastion)).toEqual({});
  });
});

describe("recording a Sanctum's Empower", () => {
  it("keeps the beneficiary, and asks for the rite after the card is marked", async () => {
    // Arrange
    const ctx = await setup({
      subtype: "sanctum",
      system: { progress: { value: 0, max: 7, order: "empower", paid: false } },
      card: { order: "empower", costs: { gold: 0, days: 7 } },
    });
    await ctx.facility.setFlag(M, "beneficiary", "Actor.friend1");
    const marked: boolean[] = [];
    const rites = vi.fn(() => {
      marked.push(ctx.card.getFlag(M, "recorded") === true);
      return Promise.resolve();
    });

    // Act
    const answer = await record({ ...ctx, deps: { ...ctx.deps, rites } });

    // Assert
    expect(answer.ok).toBe(true);
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.beneficiary).toBe(
      "Actor.friend1",
    );
    expect(rites).toHaveBeenCalledWith(ctx.facility, "empower");
    expect(marked).toEqual([true]);
  });
});

describe("room crafts at recording (M6 part 4)", () => {
  const WIDGET = "Item.widget";

  async function crafting(uuid: string, doc: object, options: Options = {}) {
    const ctx = await setup({
      gp: 500,
      ...options,
      system: {
        progress: { value: 0, max: 60, order: "craft", paid: false },
        craft: { item: uuid, quantity: 1 },
        size: "roomy",
        ...options.system,
      },
    });
    ctx.world.documents.set(uuid, doc);
    return ctx;
  }

  const widget = {
    type: "loot",
    uuid: WIDGET,
    system: { identifier: "widget", type: { value: "gear" } },
  };

  it("holds an item no tool list knows, with a card for the GMs", async () => {
    const ctx = await crafting(WIDGET, widget);
    expect(await record(ctx)).toEqual(refused("unlisted"));
    expect(holdOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      reason: "unlisted",
      costGp: 200,
      craftItem: WIDGET,
    });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.facility.system.progress).toMatchObject({ order: "craft" });
    const card = ctx.world.messages.at(-1) as { whisper?: string[] };
    expect(card.whisper).toEqual(["gm1"]);
  });

  it("posts one card however often the same item is issued", async () => {
    const ctx = await crafting(WIDGET, widget);
    await record(ctx);
    const cards = ctx.world.messages.length;
    expect(await record(ctx)).toEqual(refused("unlisted"));
    expect(ctx.world.messages).toHaveLength(cards);
  });

  it("never takes the typed gold for an item the rules can't price", async () => {
    const ctx = await crafting(WIDGET, widget, {
      card: { costs: { gold: 999, days: 60 } },
    });
    ctx.craftCost.mockResolvedValue(undefined as never);
    await record(ctx);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toMatchObject({ costGp: 0 });
  });

  it("records an unknown item a GM orders, as the GM's numbers stand", async () => {
    const ctx = await crafting(WIDGET, widget);
    expect((await record(ctx, GM)).ok).toBe(true);
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("refuses another tool's item and clears the room", async () => {
    const rope = {
      type: "consumable",
      system: { identifier: "rope", type: { value: "trinket" } },
    };
    const ctx = await crafting("Item.rope", rope);
    expect(await record(ctx)).toEqual(refused("caps"));
    expect(ctx.facility.system.progress).toMatchObject({ order: "" });
  });

  it("prices a Laboratory poison at half price in exactly 7 days", async () => {
    const torpor = {
      type: "consumable",
      system: { identifier: "torpor", type: { value: "poison" } },
    };
    const ctx = await crafting("Item.torpor", torpor, {
      subtype: "laboratory",
    });
    ctx.craftCost.mockResolvedValue({ gold: 300, days: 60 });
    const result = valueOf(await record(ctx));
    expect(result).toMatchObject({ costGp: 300, days: 7 });
    expect(ctx.facility.system.progress).toMatchObject({ max: 7 });
  });

  it("gives the Arcane Study's focus for free in 7 days", async () => {
    const crystal = {
      type: "equipment",
      system: { identifier: "crystal", type: { value: "trinket" } },
    };
    const ctx = await crafting("Item.crystal", crystal, {
      subtype: "arcaneStudy",
    });
    ctx.craftCost.mockResolvedValue({ gold: 5, days: 1 });
    const result = valueOf(await record(ctx));
    expect(result).toMatchObject({ status: "free", costGp: 0, days: 7 });
  });

  it("sets a Garden's harvest to the rules' number", async () => {
    const rations = {
      type: "consumable",
      system: { identifier: "rations", type: { value: "food" } },
    };
    const ctx = await crafting("Item.rations", rations, {
      subtype: "garden",
      card: { order: "harvest" },
      system: {
        progress: { value: 0, max: 7, order: "harvest", paid: false },
      },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    expect((await record(ctx)).ok).toBe(true);
    expect(ctx.facility.system.craft).toMatchObject({ quantity: 100 });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      quantity: 100,
    });
  });

  it("refuses a harvest the Garden's type doesn't give", async () => {
    const perfume = {
      type: "loot",
      system: { identifier: "perfume", type: { value: "gear" } },
    };
    const ctx = await crafting("Item.perfume", perfume, {
      subtype: "garden",
      card: { order: "harvest" },
      system: {
        progress: { value: 0, max: 7, order: "harvest", paid: false },
      },
    });
    await ctx.facility.setFlag(M, "gardenTypes", ["food"]);
    expect(await record(ctx)).toEqual(refused("caps"));
  });
});

describe("what a cancel needs, kept at recording (order changes)", () => {
  it("keeps the card and the bastion turn the order was given in", async () => {
    // Arrange
    const ctx = await setup();
    const gm = memoryGmState();
    await gm.update(ctx.bastion.id, { turn: 3 });
    const deps = { ...ctx.deps, gm };

    // Act
    const prepared = recordAction(deps)(ctx.payload, PLAYER);
    await ("run" in prepared ? prepared.run() : prepared);

    // Assert
    expect(recordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      messageId: ctx.card.id,
      turn: 3,
    });
  });
});

describe("a run's orders lock at issue (order changes)", () => {
  it("records a replayed order locked at the world's time", async () => {
    const ctx = await setup({ gp: 500 });

    await record(ctx, PLAYER, { ...ctx.payload, replay: true });

    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBe(
      ctx.world.time,
    );
  });

  it("records an order given by hand open", async () => {
    const ctx = await setup({ gp: 500 });

    await record(ctx);

    expect(recordOf(ctx.bastion, ctx.facility.id)?.lockedAt).toBeUndefined();
  });
});
