import { describe, expect, it, vi } from "vitest";
import type { ResearchRequest } from "../../src/domain/research-requests.ts";
import {
  answerResearch,
  TRINKET_FILTERS,
} from "../../src/foundry/research-answer.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeItem,
} from "../fakes.ts";

const M = "immersive-bastions";
const PAGE = "JournalEntry.j1.JournalEntryPage.p1";
const CHARM = "Compendium.dnd5e.equipment24.Item.charm";
const GM = { id: "gm1", isGM: true };

async function setup(request: Partial<ResearchRequest> = {}, withPage = true) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "library");
  const bastion = await ensureStorage(world, character);
  const stored: ResearchRequest = {
    id: "r1",
    kind: "lore",
    facilityId: facility.id,
    room: "Library",
    topic: "Vecna",
    ...(withPage ? { pageUuid: PAGE } : {}),
    turn: 2,
    at: 500,
    ...request,
  };
  await bastion.setFlag(M, "researchRequests", { r1: stored });
  const entry = { update: vi.fn(() => Promise.resolve()) };
  const page = {
    documentName: "JournalEntryPage",
    parent: entry,
    update: vi.fn(() => Promise.resolve()),
  };
  world.documents.set(PAGE, page);
  const deps = { port: world.port, recipients: () => ["player1", "gm1"] };
  const owned = { character, bastion };
  const answer = (action: string, extra: object = {}, caller = GM) =>
    answerResearch(
      owned,
      { characterUuid: character.uuid, requestId: "r1", action, ...extra },
      caller,
      deps,
    );
  return { world, character, facility, bastion, entry, page, answer };
}

const waiting = (ctx: Awaited<ReturnType<typeof setup>>): object =>
  ctx.bastion.getFlag(M, "researchRequests") ?? {};

const lastCard = (ctx: Awaited<ReturnType<typeof setup>>): string =>
  JSON.stringify(ctx.world.messages.at(-1));

describe("answering a lore question", () => {
  it("shows the page to the owners, ends the request, and tells them", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const result = await ctx.answer("answered");

    // Assert
    expect(result).toEqual({ ok: true, value: "answered" });
    expect(ctx.page.update).toHaveBeenCalledWith({ "ownership.default": -1 });
    expect(ctx.entry.update).toHaveBeenCalledWith({
      ownership: { default: 0, player1: 2 },
    });
    expect(waiting(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain(`@UUID[${PAGE}]`);
  });

  it("ends the request even when the page was deleted", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.documents.delete(PAGE);

    // Act
    const result = await ctx.answer("answered");

    // Assert
    expect(result.ok).toBe(true);
    expect(waiting(ctx)).toEqual({});
    expect(lastCard(ctx)).not.toContain("@UUID");
  });

  it("drops a question, leaving its page hidden", async () => {
    // Arrange
    const ctx = await setup({ kind: "spies", topic: "" });

    // Act
    await ctx.answer("drop");

    // Assert
    expect(ctx.page.update).not.toHaveBeenCalled();
    expect(waiting(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("research.card.dropped");
  });
});

describe("answering a noble's news", () => {
  const news = { kind: "news" as const, room: "Residence", topic: "Zara" };

  it("tells the owners the news was answered, in its own words", async () => {
    // Arrange
    const ctx = await setup(news);

    // Act
    await ctx.answer("answered");

    // Assert
    expect(lastCard(ctx)).toContain("research.card.newsAnswered");
    expect(lastCard(ctx)).toContain(`@UUID[${PAGE}]{Zara}`);
    expect(lastCard(ctx)).not.toContain("research.card.answered");
  });

  it("says so when its page is gone, or the GM drops it", async () => {
    // Arrange
    const gone = await setup(news);
    gone.world.documents.delete(PAGE);
    const dropped = await setup(news);

    // Act
    await gone.answer("answered");
    await dropped.answer("drop");

    // Assert
    expect(lastCard(gone)).toContain("research.card.newsAnsweredGone");
    expect(lastCard(dropped)).toContain("research.card.newsDropped");
  });
});

describe("the GM's pick for a trinket", () => {
  const trinket = { kind: "trinket" as const, topic: "" };

  it("puts the picked item into the room's storage and ends the request", async () => {
    // Arrange
    const ctx = await setup(trinket, false);
    ctx.world.documents.set(
      CHARM,
      new FakeItem({ name: "Charm Bracelet", pack: "dnd5e.equipment24" }),
    );

    // Act
    const result = await ctx.answer("pick", { uuid: CHARM });

    // Assert
    expect(result.ok).toBe(true);
    const stored = ctx.bastion.items.find(
      (i) => i.getFlag(M, "sourceUuid") === CHARM,
    );
    expect(stored?.name).toBe("Charm Bracelet");
    expect(waiting(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("Charm Bracelet");
  });

  it("ends the request with nothing found", async () => {
    const ctx = await setup(trinket, false);
    await ctx.answer("nothing");
    expect(waiting(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("research.card.noTrinket");
  });

  it("refuses an item that isn't straight in a compendium, keeping the request", async () => {
    // Arrange
    const ctx = await setup(trinket, false);

    // Act
    const result = await ctx.answer("pick", { uuid: CHARM });

    // Assert
    expect(result).toEqual({ ok: false, code: "missing" });
    expect(Object.keys(waiting(ctx))).toEqual(["r1"]);
  });
});

describe("refusing an answer", () => {
  it("refuses a player, a malformed request, an unknown id and a wrong action", async () => {
    // Arrange
    const ctx = await setup();

    // Act
    const player = await ctx.answer(
      "answered",
      {},
      { id: "player1", isGM: false },
    );
    const malformed = await ctx.answer("constructor");
    const unknown = await ctx.answer("answered", { requestId: "constructor" });
    const wrong = await ctx.answer("nothing");

    // Assert
    expect(player).toEqual({ ok: false, code: "forbidden" });
    expect(malformed).toEqual({ ok: false, code: "malformed" });
    expect(unknown).toEqual({ ok: false, code: "missing" });
    expect(wrong).toEqual({ ok: false, code: "malformed" });
    expect(Object.keys(waiting(ctx))).toEqual(["r1"]);
  });
});

describe("TRINKET_FILTERS", () => {
  it("locks dnd5e's browser to Common physical items", () => {
    expect(TRINKET_FILTERS.filters.locked).toEqual({
      documentClass: "Item",
      types: new Set([
        "weapon",
        "equipment",
        "consumable",
        "tool",
        "loot",
        "container",
      ]),
      additional: { rarity: { common: 1, _blank: -1 } },
    });
  });
});
