import { describe, expect, it } from "vitest";
import {
  MAX_REQUESTS,
  answerFits,
  hasRoomFor,
  readResearchAnswer,
  readRequests,
  requestOf,
  type ResearchRequest,
} from "../../src/domain/research-requests.ts";

const request = (
  overrides: Partial<ResearchRequest> = {},
): ResearchRequest => ({
  id: "r1",
  kind: "lore",
  facilityId: "f1",
  room: "Library",
  topic: "The Crown of Horns",
  pageUuid: "JournalEntry.j1.JournalEntryPage.p1",
  turn: 3,
  at: 100,
  ...overrides,
});

describe("readRequests", () => {
  it("keeps every well-formed kind", () => {
    // Arrange
    const raw = {
      a: request({ id: "a" }),
      b: request({ id: "b", kind: "spies", topic: "" }),
      c: { id: "c", kind: "trinket", facilityId: "f2", room: "Trophy Room" },
    };
    const trinket = { ...raw.c, topic: "", turn: 1, at: 5 };

    // Act
    const read = readRequests({ ...raw, c: trinket });

    // Assert
    expect(Object.keys(read)).toEqual(["a", "b", "c"]);
    expect(read.c?.pageUuid).toBeUndefined();
  });

  it("drops a request whose key isn't its id, or with a bad field", () => {
    // Arrange
    const raw = {
      x: request({ id: "y" }),
      b: request({ id: "b", kind: "constructor" as never }),
      c: request({ id: "c", facilityId: "bad id" }),
      d: request({ id: "d", turn: -1 }),
      e: request({ id: "e", pageUuid: "Actor.x" }),
      f: request({ id: "f", topic: "a".repeat(5000) }),
      g: request({ id: "g", at: Number.POSITIVE_INFINITY }),
    };

    // Act
    const read = readRequests(raw);

    // Assert
    expect(read).toEqual({});
  });

  it("reads at most the cap, and nothing from a non-object", () => {
    // Arrange
    const many = Object.fromEntries(
      Array.from({ length: MAX_REQUESTS + 5 }, (_, i) => [
        `r${i}`,
        request({ id: `r${i}` }),
      ]),
    );

    // Act
    const read = readRequests(many);

    // Assert
    expect(Object.keys(read)).toHaveLength(MAX_REQUESTS);
    expect(readRequests(null)).toEqual({});
    expect(readRequests([request()])).toEqual({});
  });

  it("cleans the room and topic it reads", () => {
    const read = readRequests({
      r1: request({ room: "Lib[rary]", topic: "The {Crown}" }),
    });
    expect(read.r1?.room).toBe("Library");
    expect(read.r1?.topic).toBe("The Crown");
  });
});

describe("requestOf and hasRoomFor", () => {
  it("finds own keys only", () => {
    const requests = readRequests({ r1: request() });
    expect(requestOf(requests, "r1")?.id).toBe("r1");
    expect(requestOf(requests, "constructor")).toBeUndefined();
    expect(requestOf(requests, "toString")).toBeUndefined();
  });

  it("has room until the cap", () => {
    const full = Object.fromEntries(
      Array.from({ length: MAX_REQUESTS }, (_, i) => [
        `r${i}`,
        request({ id: `r${i}` }),
      ]),
    );
    expect(hasRoomFor(readRequests({}))).toBe(true);
    expect(hasRoomFor(readRequests(full))).toBe(false);
  });
});

describe("readResearchAnswer", () => {
  const base = {
    characterUuid: "Actor.abc",
    requestId: "r1",
    action: "answered",
  };

  it("reads each action, and a pick's compendium item", () => {
    expect(readResearchAnswer(base)).toEqual(base);
    expect(readResearchAnswer({ ...base, action: "drop" })?.action).toBe(
      "drop",
    );
    expect(
      readResearchAnswer({
        ...base,
        action: "pick",
        uuid: "Compendium.dnd5e.equipment24.Item.abc",
      }),
    ).toEqual({
      ...base,
      action: "pick",
      uuid: "Compendium.dnd5e.equipment24.Item.abc",
    });
    expect(readResearchAnswer({ ...base, action: "nothing" })?.action).toBe(
      "nothing",
    );
  });

  it("refuses what doesn't read", () => {
    expect(readResearchAnswer(null)).toBeUndefined();
    expect(
      readResearchAnswer({ ...base, action: "constructor" }),
    ).toBeUndefined();
    expect(
      readResearchAnswer({ ...base, requestId: "bad id" }),
    ).toBeUndefined();
    expect(
      readResearchAnswer({ ...base, characterUuid: "Item.x" }),
    ).toBeUndefined();
    expect(readResearchAnswer({ ...base, action: "pick" })).toBeUndefined();
    expect(
      readResearchAnswer({ ...base, action: "pick", uuid: "Item.world" }),
    ).toBeUndefined();
  });
});

describe("answerFits", () => {
  it("answers or drops a question, picks or clears a trinket", () => {
    expect(answerFits("lore", "answered")).toBe(true);
    expect(answerFits("spies", "drop")).toBe(true);
    expect(answerFits("trinket", "pick")).toBe(true);
    expect(answerFits("trinket", "nothing")).toBe(true);
    expect(answerFits("lore", "pick")).toBe(false);
    expect(answerFits("trinket", "answered")).toBe(false);
  });

  it("answers or drops the Noble Residence's news", () => {
    expect(answerFits("news", "answered")).toBe(true);
    expect(answerFits("news", "drop")).toBe(true);
    expect(answerFits("news", "pick")).toBe(false);
  });
});

describe("a news request", () => {
  it("reads back with its topic", () => {
    const raw = { n1: request({ id: "n1", kind: "news", topic: "Zara" }) };

    expect(readRequests(raw).n1?.kind).toBe("news");
  });
});

describe("the Inquisitive Agency's watch request", () => {
  it("reads back with the person as its topic, answered or dropped", () => {
    const raw = { w1: request({ id: "w1", kind: "watch", topic: "Ilyan" }) };

    expect(readRequests(raw).w1).toMatchObject({
      kind: "watch",
      topic: "Ilyan",
    });
    expect(answerFits("watch", "answered")).toBe(true);
    expect(answerFits("watch", "drop")).toBe(true);
    expect(answerFits("watch", "pick")).toBe(false);
  });
});
