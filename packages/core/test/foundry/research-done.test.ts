import { describe, expect, it, vi } from "vitest";
import type { ResearchNote } from "../../src/domain/research.ts";
import { MAX_REQUESTS } from "../../src/domain/research-requests.ts";
import type {
  LoreEntry,
  LoreJournals,
  LorePage,
} from "../../src/foundry/lore-journal.ts";
import {
  researchDone,
  type OutcomeDeps,
} from "../../src/foundry/research-done.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  FakeItem,
  type FakeActor,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";
const WAND = "Compendium.dnd-dungeon-masters-guide.equipment.Item.wand";

/** A journal entry that keeps what is written to it. */
class FakeEntry implements LoreEntry {
  readonly id: string;
  readonly uuid: string;
  readonly data: object;
  readonly pages: FakePage[] = [];
  readonly updates: object[] = [];
  constructor(id: string, data: object) {
    this.id = id;
    this.data = data;
    this.uuid = `JournalEntry.${id}`;
  }
  update(data: object): Promise<unknown> {
    this.updates.push(data);
    return Promise.resolve(this);
  }
  createEmbeddedDocuments(
    _type: "JournalEntryPage",
    data: readonly object[],
  ): Promise<readonly LorePage[]> {
    const made = data.map(
      (d, i) => new FakePage(`p${String(this.pages.length + i + 1)}`, this, d),
    );
    this.pages.push(...made);
    return Promise.resolve(made);
  }
}

class FakePage implements LorePage {
  readonly id: string;
  readonly uuid: string;
  readonly data: object;
  readonly updates: object[] = [];
  constructor(id: string, entry: FakeEntry, data: object) {
    this.id = id;
    this.data = data;
    this.uuid = `${entry.uuid}.JournalEntryPage.${id}`;
  }
  update(data: object): Promise<unknown> {
    this.updates.push(data);
    return Promise.resolve(this);
  }
}

function fakeJournals() {
  const entries = new Map<string, FakeEntry>();
  const journals: LoreJournals = {
    get: (id) => entries.get(id),
    create: (data) => {
      const entry = new FakeEntry(`j${String(entries.size + 1)}`, data);
      entries.set(entry.id, entry);
      return Promise.resolve(entry);
    },
  };
  return { entries, journals };
}

async function setup(
  subtype: string,
  note: ResearchNote | null,
  options: { implement?: string } = {},
) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, subtype);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    entryId: null,
    order: "research",
    craftItem: null,
    quantity: 1,
    buildingSize: null,
    size: "roomy",
    trade: null,
    days: 7,
    costGp: 0,
    recruit: null,
    note,
    issuedAt: 900,
    by: "player1",
  });
  const { entries, journals } = fakeJournals();
  const deps: OutcomeDeps = {
    port: world.port,
    recipients: () => ["player1", "gm1"],
    journals,
    turnOf: () => 4,
    drawImplement: vi.fn(() => Promise.resolve(options.implement)),
  };
  return { world, character, facility, bastion, entries, deps };
}

const requestsOf = (bastion: FakeActor): Record<string, unknown> =>
  (bastion.getFlag(M, "researchRequests") ?? {}) as Record<string, unknown>;

const lastCard = (world: FakeWorld): Record<string, unknown> =>
  world.messages.at(-1) as Record<string, unknown>;

const done = (ctx: Awaited<ReturnType<typeof setup>>) =>
  researchDone(ctx.facility as unknown as FacilityItem, ctx.deps);

describe("a lore room's research", () => {
  it("opens a hidden page in the owner's lore journal and waits for the GM", async () => {
    // Arrange
    const ctx = await setup("library", { kind: "lore", topic: "Vecna" });

    // Act
    await done(ctx);

    // Assert: the journal, readable by the owner
    const [entry] = [...ctx.entries.values()];
    expect(entry?.data).toMatchObject({
      ownership: { default: 0, player1: 2 },
    });
    expect(ctx.bastion.getFlag(M, "loreJournal")).toBe(entry?.id);
    // the page, hidden from players until answered
    const page = entry?.pages[0];
    expect(page?.data).toMatchObject({
      type: "text",
      ownership: { default: 0 },
    });
    expect(JSON.stringify(page?.data)).toContain("Vecna");
    // the request, for the GM's to-do
    const requests = Object.values(requestsOf(ctx.bastion));
    expect(requests).toEqual([
      expect.objectContaining({
        kind: "lore",
        facilityId: ctx.facility.id,
        topic: "Vecna",
        pageUuid: page?.uuid,
        turn: 4,
        at: 1000,
      }),
    ]);
    // the card, to the owners and the GMs, naming the request
    const card = lastCard(ctx.world);
    expect(card.whisper).toEqual(["player1", "gm1"]);
    expect(JSON.stringify(card.flags)).toContain(
      (requests[0] as { id: string }).id,
    );
  });

  it("asks the GM for lore as if by Legend Lore at a Cult of the Dragon Archive", async () => {
    // Arrange: the Arcane Study's subtype, the book's identifier (8.13)
    const ctx = await setup("arcaneStudy", { kind: "lore", topic: "Tiamat" });
    await ctx.facility.update({
      system: { identifier: "cult-of-the-dragon-archive" },
    });

    // Act
    await done(ctx);

    // Assert
    const page = [...ctx.entries.values()][0]?.pages[0];
    expect(JSON.stringify(page?.data)).toContain("Tiamat");
    expect(JSON.stringify(page?.data)).toContain(`${M}.research.page.legend`);
  });

  it("asks the GM for lore as if by Legend Lore at a Museum", async () => {
    // Arrange: the book's room, with no subtype
    const ctx = await setup("", { kind: "lore", topic: "Dhakaan" });
    await ctx.facility.update({ system: { identifier: "museum" } });

    // Act
    await done(ctx);

    // Assert
    const page = [...ctx.entries.values()][0]?.pages[0];
    expect(JSON.stringify(page?.data)).toContain("Dhakaan");
    expect(JSON.stringify(page?.data)).toContain(`${M}.research.page.legend`);
  });

  it("keeps one journal per character, and makes another when it is gone", async () => {
    // Arrange
    const ctx = await setup("archive", { kind: "lore", topic: "The Rod" });

    // Act
    await done(ctx);
    await done(ctx);
    ctx.entries.clear();
    await done(ctx);

    // Assert
    expect(ctx.entries.size).toBe(1);
    expect([...ctx.entries.values()][0]?.id).toBe("j1");
    expect(Object.keys(requestsOf(ctx.bastion))).toHaveLength(3);
  });

  it("asks the GM for a spies' report, with the creature looked for", async () => {
    // Arrange
    const ctx = await setup("pub", { kind: "spies", creature: "Strahd" });

    // Act
    await done(ctx);

    // Assert
    const [request] = Object.values(requestsOf(ctx.bastion));
    expect(request).toMatchObject({ kind: "spies", topic: "Strahd" });
    const page = [...ctx.entries.values()][0]?.pages[0];
    expect(JSON.stringify(page?.data)).toContain("Strahd");
  });

  it("asks without a topic when none was recorded", async () => {
    // Arrange
    const ctx = await setup("library", null);

    // Act
    await done(ctx);

    // Assert
    const [request] = Object.values(requestsOf(ctx.bastion));
    expect(request).toMatchObject({ kind: "lore", topic: "" });
    expect(JSON.stringify(lastCard(ctx.world))).toContain(
      "research.card.noTopic",
    );
  });

  it("records nothing more once the GM has the most waiting, and says so", async () => {
    // Arrange
    const ctx = await setup("library", { kind: "lore", topic: "Vecna" });
    const full = Object.fromEntries(
      Array.from({ length: MAX_REQUESTS }, (_, i) => [
        `r${String(i)}`,
        {
          id: `r${String(i)}`,
          kind: "lore",
          facilityId: ctx.facility.id,
          room: "Library",
          topic: "x",
          turn: 1,
          at: 1,
        },
      ]),
    );
    await ctx.bastion.setFlag(M, "researchRequests", full);

    // Act
    await done(ctx);

    // Assert
    expect(ctx.entries.size).toBe(0);
    expect(Object.keys(requestsOf(ctx.bastion))).toHaveLength(MAX_REQUESTS);
    expect(JSON.stringify(lastCard(ctx.world))).toContain("research.card.full");
  });
});

describe("the Inquisitive Agency's research", () => {
  const agency = async (note: ResearchNote | null) => {
    const ctx = await setup("", note);
    await ctx.facility.update({
      name: "Agency",
      system: { identifier: "inquisitive-agency" },
    });
    return ctx;
  };

  it("asks the GM for the agents' report on the person named, with no die", async () => {
    // Arrange
    const ctx = await agency({ kind: "watch", person: "Baron Ilyan" });
    const roll = vi.spyOn(ctx.world.port, "roll");

    // Act
    await done(ctx);

    // Assert: the page names the person and what the agents look for
    const page = [...ctx.entries.values()][0]?.pages[0];
    const text = JSON.stringify(page?.data);
    expect(text).toContain("Agency: Baron Ilyan");
    expect(text).toContain(`${M}.research.page.watch`);
    expect(text).toContain(`${M}.research.page.watchWhat`);
    // a request the GM answers, and a card naming it
    const [request] = Object.values(requestsOf(ctx.bastion));
    expect(request).toMatchObject({
      kind: "watch",
      room: "Agency",
      topic: "Baron Ilyan",
      pageUuid: page?.uuid,
    });
    const card = JSON.stringify(lastCard(ctx.world));
    expect(card).toContain("research.card.watch ");
    expect(card).toContain((request as { id: string }).id);
    expect(roll).not.toHaveBeenCalled();
  });

  it("asks without a person when none was recorded", async () => {
    // Arrange
    const ctx = await agency(null);

    // Act
    await done(ctx);

    // Assert
    const [request] = Object.values(requestsOf(ctx.bastion));
    expect(request).toMatchObject({ kind: "watch", topic: "" });
    const page = [...ctx.entries.values()][0]?.pages[0];
    expect(JSON.stringify(page?.data)).toContain(
      `${M}.research.page.watchNobody`,
    );
    expect(JSON.stringify(lastCard(ctx.world))).toContain(
      "research.card.watchNobody",
    );
  });

  it("builds a new network after a move: settled, a card, no question", async () => {
    // Arrange: recorded as settling, so its old note doesn't count
    const ctx = await agency({ kind: "watch", person: "Baron Ilyan" });
    await ctx.facility.setFlag(M, "unsettled", true);
    await ctx.bastion.setFlag(
      M,
      `orderRecords.${ctx.facility.id}.settling`,
      true,
    );

    // Act
    await done(ctx);

    // Assert
    expect(ctx.facility.getFlag(M, "unsettled")).toBeUndefined();
    expect(requestsOf(ctx.bastion)).toEqual({});
    expect(ctx.entries.size).toBe(0);
    expect(ctx.world.messages).toHaveLength(1);
    expect(JSON.stringify(lastCard(ctx.world))).toContain(
      `${M}.travel.card.network {&quot;room&quot;:&quot;Agency&quot;}`,
    );
  });

  it("gives its report when issued before the move, and stays unsettled", async () => {
    // Arrange
    const ctx = await agency({ kind: "watch", person: "Baron Ilyan" });
    await ctx.facility.setFlag(M, "unsettled", true);

    // Act
    await done(ctx);

    // Assert
    expect(Object.values(requestsOf(ctx.bastion))).toHaveLength(1);
    expect(ctx.facility.getFlag(M, "unsettled")).toBe(true);
  });
});

describe("the Trophy Room's trinket hunt", () => {
  it("finds nothing on an odd roll", async () => {
    // Arrange
    const ctx = await setup("trophyRoom", { kind: "trinket" });
    ctx.world.rolls.push([1]);

    // Act
    await done(ctx);

    // Assert
    expect(ctx.deps.drawImplement).not.toHaveBeenCalled();
    expect(requestsOf(ctx.bastion)).toEqual({});
    expect(JSON.stringify(lastCard(ctx.world))).toContain(
      "research.card.nothing",
    );
  });

  it("puts the DMG table's implement into the room's storage on an even roll", async () => {
    // Arrange
    const ctx = await setup(
      "trophyRoom",
      { kind: "trinket" },
      {
        implement: WAND,
      },
    );
    ctx.world.documents.set(
      WAND,
      new FakeItem({ name: "Wand of Pyrotechnics", type: "consumable" }),
    );
    ctx.world.rolls.push([2]);

    // Act
    await done(ctx);

    // Assert
    const stored = ctx.bastion.items.find(
      (i) => i.getFlag(M, "sourceUuid") === WAND,
    );
    expect(stored?.name).toBe("Wand of Pyrotechnics");
    expect(requestsOf(ctx.bastion)).toEqual({});
    expect(JSON.stringify(lastCard(ctx.world))).toContain(
      "Wand of Pyrotechnics",
    );
  });

  it("leaves the pick to the GM without the table, or when its item is gone", async () => {
    // Arrange
    const none = await setup("trophyRoom", { kind: "trinket" });
    const gone = await setup(
      "trophyRoom",
      { kind: "trinket" },
      {
        implement: WAND,
      },
    );
    none.world.rolls.push([2]);
    gone.world.rolls.push([2]);

    // Act
    await done(none);
    await done(gone);

    // Assert
    for (const ctx of [none, gone]) {
      const [request] = Object.values(requestsOf(ctx.bastion));
      expect(request).toMatchObject({ kind: "trinket", topic: "" });
      expect(request).not.toHaveProperty("pageUuid");
      expect(JSON.stringify(lastCard(ctx.world))).toContain(
        "research.card.pick",
      );
    }
  });
});
