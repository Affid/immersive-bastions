import { describe, expect, it } from "vitest";
import {
  MAX_REQUESTS,
  hasRoomFor,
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
