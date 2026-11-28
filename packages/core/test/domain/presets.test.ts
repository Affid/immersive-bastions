import { describe, expect, it } from "vitest";
import {
  isTag,
  MAX_ENTRIES,
  readAppliedState,
  readPresets,
  storedPreset,
} from "../../src/domain/presets.ts";

const TAG_A = "AAAAAAAAAAAAAAAA";
const TAG_B = "BBBBBBBBBBBBBBBB";

const tileLook = { hidden: false, alpha: 1, texture: { src: "a.webp" } };
const tile = { type: "Tile", look: tileLook };
const door = { type: "Wall", look: { ds: 1 } };

describe("readPresets", () => {
  it("reads presets by state, their entries stored as a list and read by tag", () => {
    // Arrange: lists, because Foundry replaces arrays on update
    const raw = {
      idle: { capturedAt: 10, entries: [{ tag: TAG_A, ...tile }] },
      "working:craft": { capturedAt: 20, entries: [{ tag: TAG_B, ...door }] },
    };

    // Act
    const { presets, dropped } = readPresets(raw);

    // Assert
    expect(dropped).toBe(0);
    expect(presets).toEqual({
      idle: { capturedAt: 10, entries: { [TAG_A]: tile } },
      "working:craft": { capturedAt: 20, entries: { [TAG_B]: door } },
    });
  });

  it("drops unknown states, bad tags, repeated tags, unknown types and bad looks, and counts them", () => {
    const raw = {
      "working:maintain": { capturedAt: 1, entries: [{ tag: TAG_A, ...tile }] },
      idle: {
        capturedAt: 1,
        entries: [
          { tag: TAG_A, ...tile },
          { tag: TAG_A, ...door },
          { tag: "not a tag", ...tile },
          { tag: TAG_B, type: "Token", look: {} },
          { tag: "CCCCCCCCCCCCCCCC", type: "Tile", look: { hidden: 1 } },
          "junk",
        ],
      },
    };

    const { presets, dropped } = readPresets(raw);

    expect(presets).toEqual({
      idle: { capturedAt: 1, entries: { [TAG_A]: tile } },
    });
    expect(dropped).toBe(6);
  });

  it("drops a preset without a capture time or a list of entries", () => {
    const { presets, dropped } = readPresets({
      idle: { entries: [] },
      working: { capturedAt: 3, entries: {} },
      locked: "x",
    });

    expect(presets).toEqual({});
    expect(dropped).toBe(3);
  });

  it("reads at most the limit of entries per preset", () => {
    const entries = Array.from({ length: MAX_ENTRIES + 5 }, (_, i) => ({
      tag: `T${String(i).padStart(15, "0")}`,
      ...door,
    }));

    const { presets, dropped } = readPresets({
      idle: { capturedAt: 1, entries },
    });

    expect(Object.keys(presets.idle?.entries ?? {})).toHaveLength(MAX_ENTRIES);
    expect(dropped).toBe(5);
  });

  it("reads anything that isn't an object as no presets", () => {
    expect(readPresets(undefined)).toEqual({ presets: {}, dropped: 0 });
    expect(readPresets([1, 2])).toEqual({ presets: {}, dropped: 0 });
  });
});

describe("storedPreset", () => {
  it("stores the entries as a list that reads back the same", () => {
    // Arrange
    const preset = {
      capturedAt: 7,
      entries: {
        [TAG_A]: { type: "Tile" as const, look: tileLook },
        [TAG_B]: { type: "Wall" as const, look: { ds: 2 } },
      },
    };

    // Act
    const stored = storedPreset(preset);

    // Assert
    expect(stored).toEqual({
      capturedAt: 7,
      entries: [
        { tag: TAG_A, type: "Tile", look: tileLook },
        { tag: TAG_B, type: "Wall", look: { ds: 2 } },
      ],
    });
    expect(readPresets({ idle: stored }).presets.idle).toEqual(preset);
  });
});

describe("readAppliedState", () => {
  it("reads a known state and nothing else", () => {
    expect(readAppliedState("working")).toBe("working");
    expect(readAppliedState("bogus")).toBeUndefined();
    expect(readAppliedState(undefined)).toBeUndefined();
  });
});

describe("isTag", () => {
  it("accepts Foundry's sixteen-character ids only", () => {
    expect(isTag(TAG_A)).toBe(true);
    expect(isTag("short")).toBe(false);
    expect(isTag(`${TAG_A}!`)).toBe(false);
    expect(isTag(7)).toBe(false);
  });
});
