import { describe, expect, it, vi } from "vitest";
import { NOBLE_RESIDENCE } from "../../src/domain/faerun-rooms.ts";
import type { ResearchNote } from "../../src/domain/research.ts";
import { MAX_REQUESTS } from "../../src/domain/research-requests.ts";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import type {
  LoreEntry,
  LoreJournals,
  LorePage,
} from "../../src/foundry/lore-journal.ts";
import { nobleDone } from "../../src/foundry/noble-done.ts";
import { readyForRecruit, recruitDone } from "../../src/foundry/recruits.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { visitorsAttacked } from "../../src/foundry/visitors.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const ISSUED = 40;
const NEWS = { kind: "news", who: "Zara", place: "Waterdeep" } as const;

interface Made {
  readonly name: string;
  readonly text: { readonly content: string };
  readonly ownership: object;
}

/** One lore journal that keeps the pages written to it. */
function fakeJournals() {
  const pages: Made[] = [];
  const entry: LoreEntry = {
    id: "j1",
    uuid: "JournalEntry.j1",
    update: () => Promise.resolve(undefined),
    createEmbeddedDocuments: (_type, data) => {
      pages.push(...(data as Made[]));
      const id = `p${String(pages.length)}`;
      const page: LorePage = {
        id,
        uuid: `JournalEntry.j1.JournalEntryPage.${id}`,
        update: () => Promise.resolve(undefined),
      };
      return Promise.resolve([page]);
    },
  };
  const journals: LoreJournals = {
    get: () => undefined,
    create: () => Promise.resolve(entry),
  };
  return { pages, journals };
}

async function setup(
  note: ResearchNote | null = NEWS,
  progress = { value: 14, max: 14, order: "recruit" },
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "", {
    identifier: NOBLE_RESIDENCE,
    progress: { ...progress, paid: true },
  });
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    entryId: null,
    order: "recruit",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    trade: null,
    days: 14,
    costGp: 0,
    recruit: null,
    note,
    trainer: null,
    issuedAt: ISSUED,
    by: "player1",
  });
  const { pages, journals } = fakeJournals();
  const deps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    journals,
    turnOf: () => 5,
  };
  const real = facility as unknown as FacilityItem;
  return { world, character, facility: real, bastion, deps, pages };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const requestsOf = (ctx: Ctx): Record<string, Record<string, unknown>> =>
  (ctx.bastion.getFlag(M, "researchRequests") ?? {}) as Record<
    string,
    Record<string, unknown>
  >;

const lastCard = (ctx: Ctx): string =>
  JSON.stringify(ctx.world.messages.at(-1));

describe("the Noble Residence's finished Recruit", () => {
  it("leaves the news to the GM on an even d2: a hidden page and a request", async () => {
    // Arrange
    const ctx = await setup();
    ctx.world.rolls.push([2]);

    // Act
    await nobleDone(ctx.facility, ctx.deps);

    // Assert: the page, hidden, with the question in the module's words
    const [page] = ctx.pages;
    expect(page?.ownership).toEqual({ default: 0 });
    expect(page?.name).toContain("Zara");
    expect(page?.text.content).toContain("faerun.news.asked");
    expect(page?.text.content).toContain("Waterdeep");
    expect(page?.text.content).toContain("faerun.news.tells");
    // the request, for the GM's to-do
    const [request] = Object.values(requestsOf(ctx));
    expect(request).toMatchObject({
      kind: "news",
      facilityId: ctx.facility.id,
      topic: "Zara",
      pageUuid: "JournalEntry.j1.JournalEntryPage.p1",
      turn: 5,
    });
    // the card says the GM answers, and names the request
    const card = lastCard(ctx);
    expect(card).toContain("faerun.card.nobleCame");
    expect(card).toContain("&quot;roll&quot;:&quot;2&quot;");
    expect(card).toContain(String(request?.id));
  });

  it("says nobody accepted on an odd d2, and asks the GM nothing", async () => {
    const ctx = await setup();
    ctx.world.rolls.push([1]);

    await nobleDone(ctx.facility, ctx.deps);

    expect(requestsOf(ctx)).toEqual({});
    expect(ctx.pages).toEqual([]);
    expect(lastCard(ctx)).toContain("faerun.card.nobleNone");
  });

  it("gives nothing when an attack sent the noble away, and rolls no die", async () => {
    // Arrange
    const ctx = await setup();
    await ctx.bastion.setFlag(M, `departed.${ctx.facility.id}`, ISSUED);
    ctx.world.rolls.push([2]);

    // Act
    await nobleDone(ctx.facility, ctx.deps);

    // Assert
    expect(requestsOf(ctx)).toEqual({});
    expect(lastCard(ctx)).toContain("faerun.card.nobleLeft");
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({});
    expect(ctx.world.rolls).toEqual([[2]]);
  });

  it("still asks the GM when no names were given", async () => {
    const ctx = await setup(null);
    ctx.world.rolls.push([2]);

    await nobleDone(ctx.facility, ctx.deps);

    expect(ctx.pages[0]?.text.content).toContain("faerun.news.unasked");
    expect(Object.values(requestsOf(ctx))[0]).toMatchObject({ topic: "" });
  });

  it("keeps no request when too many wait", async () => {
    // Arrange
    const ctx = await setup();
    const waiting = Object.fromEntries(
      Array.from({ length: MAX_REQUESTS }, (_, i) => {
        const id = `r${String(i)}`;
        const request = { id, kind: "lore", facilityId: "f1", room: "Library" };
        return [id, { ...request, topic: "x", turn: 1, at: 1 }];
      }),
    );
    await ctx.bastion.setFlag(M, "researchRequests", waiting);
    ctx.world.rolls.push([2]);

    // Act
    await nobleDone(ctx.facility, ctx.deps);

    // Assert
    expect(lastCard(ctx)).toContain("research.card.full");
    expect(ctx.pages).toEqual([]);
  });
});

describe("the noble's Recruit, from the completions", () => {
  it("loads the GM's chunk and hands it the noble", async () => {
    // Arrange
    const ctx = await setup();
    const noble = vi.fn(() => Promise.resolve());
    const services = vi.fn(() =>
      Promise.resolve({ nobleDone: noble } as unknown as GmServices),
    );
    const deps = {
      port: ctx.world.port,
      autoStaff: () => true,
      services,
      recipients: () => [],
      turnOf: () => 5,
    };

    // Act
    await readyForRecruit(ctx.facility, services);
    await recruitDone(ctx.facility, deps);

    // Assert
    expect(services).toHaveBeenCalledTimes(2);
    expect(noble).toHaveBeenCalledWith(ctx.facility, deps);
  });
});

describe("an attack while the noble stays", () => {
  it("sends the noble away in the second week, not before they arrive", async () => {
    // Arrange
    const staying = await setup(NEWS, { value: 7, max: 14, order: "recruit" });
    const coming = await setup(NEWS, { value: 6, max: 14, order: "recruit" });

    // Act
    await visitorsAttacked(staying.character, staying.bastion);
    await visitorsAttacked(coming.character, coming.bastion);

    // Assert
    expect(staying.bastion.getFlag(M, "departed")).toEqual({
      [staying.facility.id]: ISSUED,
    });
    expect(coming.bastion.getFlag(M, "departed")).toBeUndefined();
  });

  it("doesn't count an attack at the end of the first week, after its days", async () => {
    // Arrange: issued in turn 5; that turn's end took it to day 7
    const ctx = await setup(NEWS, { value: 7, max: 14, order: "recruit" });
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}.turn`, 5);

    // Act
    await visitorsAttacked(ctx.character, ctx.bastion, 5);
    const before = ctx.bastion.getFlag(M, "departed");
    await visitorsAttacked(ctx.character, ctx.bastion, 6);

    // Assert
    expect(before).toBeUndefined();
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({
      [ctx.facility.id]: ISSUED,
    });
  });

  it("goes by the order's days for a record without its turn", async () => {
    // Arrange
    const ctx = await setup(NEWS, { value: 7, max: 14, order: "recruit" });
    await ctx.bastion.setFlag(M, `orderRecords.${ctx.facility.id}.turn`, "x");

    // Act
    await visitorsAttacked(ctx.character, ctx.bastion, 5);

    // Assert
    expect(ctx.bastion.getFlag(M, "departed")).toEqual({
      [ctx.facility.id]: ISSUED,
    });
  });
});
