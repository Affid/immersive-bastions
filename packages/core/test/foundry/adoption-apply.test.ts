import { describe, expect, it, vi } from "vitest";
import { readLedger } from "../../src/foundry/flags.ts";
import { adoptAction } from "../../src/foundry/adopt-action.ts";
import { adoptKit } from "../../src/foundry/adopt-kit.ts";
import {
  applyAdoption,
  type AdoptApplyDeps,
} from "../../src/foundry/adoption-apply.ts";
import type { GmAnswer } from "../../src/foundry/gm-request.ts";
import {
  clearHold,
  holdOf,
  orderRecordOf,
  setHold,
} from "../../src/foundry/room-store.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { ChatMessageDocument } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  FakeItem,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const SWORD = "Compendium.dnd5e.items.Item.sword";
const GM_ID = "gmUserAbcdefgh12";

function orderCard(
  character: FakeActor,
  facilityId: string,
  system: object,
  timestamp = 100,
): FakeItem {
  return Object.assign(
    new FakeItem({
      name: "card",
      type: "bastionOrder",
      system: {
        item: { id: facilityId },
        order: "craft",
        costs: { gold: 8, days: 7, paid: false },
        ...system,
      },
    }),
    {
      speaker: { actor: character.id },
      author: { id: "player1", isGM: false },
      timestamp,
    },
  );
}

async function setup(paid = false) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 3, max: 7, order: "craft", paid },
    craft: { item: SWORD, quantity: 1 },
    size: "roomy",
  });
  world.documents.set(character.uuid, character);
  world.documents.set(SWORD, {
    type: "weapon",
    system: { rarity: "uncommon", properties: ["mgc"] },
  });
  const bastion = await ensureStorage(world, character);
  await setHold(bastion, facility.id, {
    reason: "unrecorded",
    costGp: 200,
    at: 1,
  });
  const card = orderCard(character, facility.id, {
    costs: { gold: 8, days: 7, paid },
  });
  const cards: FakeItem[] = [card];
  const deps: AdoptApplyDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    lookups: {
      craftCost: () => Promise.resolve({ gold: 200, days: 10 }),
      livestockWorth: () => Promise.resolve(0),
      facilitySizes: () => [],
      orderDays: () => undefined,
    },
    categoryOf: () => "armaments",
    gmIds: () => ["gm1"],
    onError: vi.fn(),
    messages: () => cards as unknown as ChatMessageDocument[],
    canUserManage: (userId) => userId === "player1",
    kit: adoptKit,
  };
  return { world, character, facility, bastion, card, cards, deps };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const valueOf = (answer: GmAnswer): unknown => {
  if (!answer.ok) throw new Error(`refused: ${answer.code}`);
  return answer.value;
};

const apply = (ctx: Ctx, request: object) =>
  applyAdoption({ characterUuid: ctx.character.uuid, ...request }, ctx.deps);

const entries = (ctx: Ctx) => Object.values(readLedger(ctx.bastion));

describe("adoptAction", () => {
  const load = () => Promise.resolve(applyAdoption);

  it("refuses a player", () => {
    const ctx = { deps: {} as AdoptApplyDeps };
    const answer = adoptAction(load, ctx.deps)(
      { characterUuid: "Actor.hero" },
      { id: "p1", isGM: false },
    );
    expect(answer).toEqual({ ok: false, code: "forbidden" });
  });

  it("refuses a request without a character", () => {
    const answer = adoptAction(load, {} as AdoptApplyDeps)(
      { characterUuid: "Scene.x" },
      { id: "gm1", isGM: true },
    );
    expect(answer).toEqual({ ok: false, code: "malformed" });
  });

  it("runs a GM's request in the character's queue", async () => {
    const ctx = await setup(true);
    const prepared = adoptAction(load, ctx.deps)(
      {
        characterUuid: ctx.character.uuid,
        orders: [
          { facilityId: ctx.facility.id, order: "craft", choice: "paid" },
        ],
      },
      { id: "gm1", isGM: true },
    );
    if (!("run" in prepared)) throw new Error("refused");
    expect(prepared.key).toBe(ctx.character.uuid);
    expect(valueOf(await prepared.run())).toEqual({ done: 1, skipped: 0 });
  });
});

describe("applyAdoption: orders under way", () => {
  it("records a room dnd5e marked paid, with a paid entry at its card's gold", async () => {
    // Arrange
    const ctx = await setup(true);

    // Act
    const answer = await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });

    // Assert
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    const [entry] = entries(ctx);
    expect(entry).toMatchObject({ amountGp: 8, status: "paid" });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)).toMatchObject({
      entryId: entry?.id,
      order: "craft",
      costGp: 8,
    });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.card.getFlag(M, "ledgerId")).toBe(entry?.id);
    expect(ctx.world.messages).toHaveLength(0);
  });

  it("charges the rules' price when the owner pays, and links dnd5e's card", async () => {
    const ctx = await setup();
    await apply(ctx, {
      orders: [
        { facilityId: ctx.facility.id, order: "craft", choice: "owner" },
      ],
    });
    const [entry] = entries(ctx);
    expect(entry).toMatchObject({ amountGp: 200, status: "awaiting" });
    expect(ctx.card.getFlag(M, "ledgerId")).toBe(entry?.id);
    expect(ctx.world.messages).toHaveLength(1);
  });

  it("records a free room with a waived entry", async () => {
    const ctx = await setup();
    await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "free" }],
    });
    expect(entries(ctx)[0]).toMatchObject({ amountGp: 200, status: "waived" });
    expect(orderRecordOf(ctx.bastion, ctx.facility.id)?.costGp).toBe(0);
  });

  it("resets a room", async () => {
    const ctx = await setup();
    await apply(ctx, {
      orders: [
        { facilityId: ctx.facility.id, order: "craft", choice: "reset" },
      ],
    });
    expect(ctx.facility.system.progress).toMatchObject({ order: "" });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
  });

  it("skips a room whose order changed since the wizard drew it", async () => {
    const ctx = await setup(true);
    const answer = await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "trade", choice: "paid" }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeDefined();
  });

  it("reads no card a stranger wrote: Paid already then costs the rules' price", async () => {
    // Arrange: player2, who doesn't own the hero, wrote the paid card
    const ctx = await setup(true);
    Object.assign(ctx.card, { author: { id: "player2", isGM: false } });

    // Act
    await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });

    // Assert
    expect(entries(ctx)[0]).toMatchObject({ amountGp: 200, status: "paid" });
    expect(ctx.card.getFlag(M, "ledgerId")).toBeUndefined();
  });

  it("reads no card whose gold is beyond the books' limit", async () => {
    const ctx = await setup(true);
    await ctx.card.update({ "system.costs.gold": 1e12 });
    await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });
    expect(entries(ctx)[0]).toMatchObject({ amountGp: 200 });
  });

  it("skips a room that is no longer held", async () => {
    const ctx = await setup();
    await clearHold(ctx.bastion, ctx.facility.id);
    const answer = await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
  });
});

describe("applyAdoption: old unpaid cards", () => {
  async function withOldCard() {
    const ctx = await setup();
    const old = orderCard(
      ctx.character,
      ctx.facility.id,
      {
        costs: { gold: 1, days: 1, paid: false },
      },
      1,
    );
    ctx.cards.push(old);
    return { ...ctx, old };
  }

  it("lets a card go: a waived entry, the card linked", async () => {
    const ctx = await withOldCard();
    const answer = await apply(ctx, {
      cards: [{ messageId: ctx.old.id, choice: "letGo" }],
    });
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    const [entry] = entries(ctx);
    expect(entry).toMatchObject({ amountGp: 1, status: "waived" });
    expect(ctx.old.getFlag(M, "ledgerId")).toBe(entry?.id);
  });

  it("makes a debt the owner pays", async () => {
    const ctx = await withOldCard();
    await apply(ctx, { cards: [{ messageId: ctx.old.id, choice: "owes" }] });
    expect(entries(ctx)[0]).toMatchObject({ amountGp: 1, status: "awaiting" });
    expect(ctx.world.messages).toHaveLength(1);
  });

  it("leaves the running order's card to its room", async () => {
    const ctx = await withOldCard();
    const answer = await apply(ctx, {
      cards: [{ messageId: ctx.card.id, choice: "letGo" }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
  });

  it("only links a card on a second try after its link failed", async () => {
    // Arrange: the first Apply wrote the debt, then failed to link the card
    const ctx = await withOldCard();
    const setFlag = ctx.old.setFlag.bind(ctx.old);
    ctx.old.setFlag = () => Promise.reject(new Error("no"));
    await apply(ctx, { cards: [{ messageId: ctx.old.id, choice: "owes" }] });
    ctx.old.setFlag = setFlag;

    // Act
    const answer = await apply(ctx, {
      cards: [{ messageId: ctx.old.id, choice: "owes" }],
    });

    // Assert: one debt, now linked
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    expect(entries(ctx)).toHaveLength(1);
    expect(ctx.old.getFlag(M, "ledgerId")).toBe(entries(ctx)[0]?.id);
  });

  it("skips a card already paid or tracked", async () => {
    const ctx = await withOldCard();
    await ctx.old.setFlag(M, "ledgerId", "e0");
    const answer = await apply(ctx, {
      cards: [{ messageId: ctx.old.id, choice: "letGo" }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
  });
});

function placed(world: FakeWorld, name: string, ownership = {}) {
  const actor = new FakeActor({ name, type: "npc", ownership });
  world.actors.push(actor);
  world.documents.set(actor.uuid, actor);
  return actor;
}

describe("applyAdoption: staff", () => {
  async function withStaff() {
    const ctx = await setup();
    // Foundry's user ids are 16 characters; this GM made the Guard.
    ctx.world.gmUsers.add(GM_ID);
    const guard = placed(ctx.world, "Guard", { default: 0, [GM_ID]: 3 });
    const captain = placed(ctx.world, "Captain");
    ctx.character.addItem({
      name: "Barrack",
      type: "facility",
      system: {
        type: { value: "special", subtype: "barrack" },
        defenders: {
          value: [guard.uuid, guard.uuid, captain.uuid],
          max: 12,
        },
        progress: { value: 0, max: null, order: "", paid: false },
        craft: { item: null, quantity: 1 },
      },
    });
    return { ...ctx, guard, captain };
  }

  it("links an actor: its role, owned like the character, kept on the books", async () => {
    // Arrange
    const ctx = await withStaff();

    // Act
    const answer = await apply(ctx, { link: [ctx.guard.uuid] });

    // Assert
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    expect(ctx.guard.getFlag(M, "role")).toBe("defender");
    expect(ctx.guard.getFlag(M, "ownerUuid")).toBe(ctx.character.uuid);
    expect(ctx.guard.ownership).toEqual(ctx.character.ownership);
    expect(ctx.bastion.getFlag(M, `adoptedStaff.${ctx.guard.id}`)).toEqual({
      ownership: { default: 0, [GM_ID]: 3 },
    });
  });

  it("makes the repeated defender the bastion's shared one", async () => {
    const ctx = await withStaff();
    await apply(ctx, { link: [ctx.guard.uuid, ctx.captain.uuid] });
    expect(ctx.bastion.getFlag(M, "defenderActor")).toBe(ctx.guard.id);
  });

  it("refuses an actor another player can see", async () => {
    const ctx = await withStaff();
    await ctx.captain.update({ ownership: { player2: 2 } });
    const answer = await apply(ctx, { link: [ctx.captain.uuid] });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
  });

  it("keeps no record of an actor whose link failed", async () => {
    const ctx = await withStaff();
    ctx.guard.update = () => Promise.reject(new Error("no"));
    const answer = await apply(ctx, { link: [ctx.guard.uuid] });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
    expect(
      ctx.bastion.getFlag(M, `adoptedStaff.${ctx.guard.id}`),
    ).toBeUndefined();
  });

  it("refuses an actor in another character's rooms, or in none", async () => {
    // Arrange: the captain also guards another character's Barrack
    const ctx = await withStaff();
    const { character: other } = characterWithFacility(ctx.world, "barrack", {
      defenders: { value: [ctx.captain.uuid], max: 12 },
    });
    ctx.world.documents.set(other.uuid, other);
    const stranger = placed(ctx.world, "Stranger");

    // Act
    const answer = await apply(ctx, {
      link: [ctx.captain.uuid, stranger.uuid],
    });

    // Assert
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 2 });
    expect(ctx.captain.getFlag(M, "role")).toBeUndefined();
  });
});

describe("applyAdoption: Gardens", () => {
  it("sets a Garden's type and records its held harvest", async () => {
    // Arrange: a food harvest dnd5e ran, held for want of a type
    const ctx = await setup();
    const garden = ctx.character.addItem({
      name: "Garden",
      type: "facility",
      system: {
        type: { value: "special", subtype: "garden" },
        size: "roomy",
        progress: { value: 3, max: 7, order: "harvest", paid: false },
        craft: { item: "Item.rations", quantity: 9999 },
      },
    });
    ctx.world.documents.set("Item.rations", {
      type: "consumable",
      system: { identifier: "rations", type: { value: "food" } },
    });
    await setHold(ctx.bastion, garden.id, {
      reason: "caps",
      costGp: 0,
      at: 1,
    });

    // Act
    const answer = await apply(ctx, {
      gardens: [{ facilityId: garden.id, types: ["food"] }],
    });

    // Assert
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    expect(garden.getFlag(M, "gardenTypes")).toEqual(["food"]);
    expect(holdOf(ctx.bastion, garden.id)).toBeUndefined();
    expect(orderRecordOf(ctx.bastion, garden.id)?.order).toBe("harvest");
  });

  it("refuses a type for a room that isn't a Garden", async () => {
    const ctx = await setup();
    const answer = await apply(ctx, {
      gardens: [{ facilityId: ctx.facility.id, types: ["food"] }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
  });
});

describe("applyAdoption: refusals", () => {
  it("refuses a malformed request or an unknown character", async () => {
    const ctx = await setup();
    expect(await applyAdoption({ characterUuid: 1 }, ctx.deps)).toEqual({
      ok: false,
      code: "malformed",
    });
    expect(
      await applyAdoption({ characterUuid: "Actor.nobody" }, ctx.deps),
    ).toEqual({ ok: false, code: "missing" });
  });

  it("counts a decision that throws as skipped and goes on", async () => {
    const ctx = await setup(true);
    ctx.bastion.update = () => Promise.reject(new Error("no"));
    const answer = await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });
    expect(valueOf(answer)).toEqual({ done: 0, skipped: 1 });
    expect(ctx.deps.onError).toHaveBeenCalled();
  });

  it("settles a room whose card can't be linked, and logs it", async () => {
    const ctx = await setup(true);
    ctx.card.update = () => Promise.reject(new Error("no"));
    const answer = await apply(ctx, {
      orders: [{ facilityId: ctx.facility.id, order: "craft", choice: "paid" }],
    });
    expect(valueOf(answer)).toEqual({ done: 1, skipped: 0 });
    expect(holdOf(ctx.bastion, ctx.facility.id)).toBeUndefined();
    expect(ctx.deps.onError).toHaveBeenCalled();
  });
});
