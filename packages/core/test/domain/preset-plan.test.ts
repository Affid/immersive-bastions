import { describe, expect, it } from "vitest";
import {
  capturePreset,
  planApply,
  summarize,
  type Placed,
} from "../../src/domain/preset-plan.ts";
import { MAX_ENTRIES, type Preset } from "../../src/domain/presets.ts";

const TAG_A = "AAAAAAAAAAAAAAAA";
const TAG_B = "BBBBBBBBBBBBBBBB";
const TAG_C = "CCCCCCCCCCCCCCCC";

const shown = { hidden: false, alpha: 1, texture: { src: "hot.webp" } };
const hidden = { hidden: true, alpha: 1, texture: { src: "hot.webp" } };

const preset: Preset = {
  capturedAt: 5,
  entries: {
    [TAG_A]: { type: "Tile", look: shown },
    [TAG_B]: { type: "Wall", look: { ds: 1 } },
    [TAG_C]: {
      type: "AmbientSound",
      look: { hidden: false, path: "a.ogg", volume: 1 },
    },
  },
};

describe("planApply", () => {
  it("updates only the placeables that differ, grouped by type", () => {
    // Arrange
    const placed: Placed[] = [
      { id: "t1", type: "Tile", tag: TAG_A, look: hidden },
      { id: "w1", type: "Wall", tag: TAG_B, look: { ds: 1 } },
    ];

    // Act
    const plan = planApply(preset, placed);

    // Assert
    expect(plan.updates).toEqual({ Tile: [{ _id: "t1", hidden: false }] });
    expect(plan.missing).toBe(1);
    expect(plan.duplicates).toBe(0);
  });

  it("gives every copy of a duplicated tag the preset's look, and counts it", () => {
    const placed: Placed[] = [
      { id: "t1", type: "Tile", tag: TAG_A, look: hidden },
      { id: "t2", type: "Tile", tag: TAG_A, look: hidden },
    ];

    const plan = planApply(preset, placed);

    expect(plan.updates.Tile).toEqual([
      { _id: "t1", hidden: false },
      { _id: "t2", hidden: false },
    ]);
    expect(plan.duplicates).toBe(1);
  });

  it("leaves what the GM changed by hand since the last preset", () => {
    // Arrange: the last preset opened the door; the GM locked it since
    const last: Preset = {
      capturedAt: 1,
      entries: {
        [TAG_A]: { type: "Tile", look: hidden },
        [TAG_B]: { type: "Wall", look: { ds: 0 } },
      },
    };
    const placed: Placed[] = [
      { id: "t1", type: "Tile", tag: TAG_A, look: hidden },
      { id: "w1", type: "Wall", tag: TAG_B, look: { ds: 2 } },
    ];

    // Act
    const plan = planApply(preset, placed, last);

    // Assert
    expect(plan.updates).toEqual({ Tile: [{ _id: "t1", hidden: false }] });
  });

  it("counts a tag on a placeable of another type as missing", () => {
    const plan = planApply(preset, [
      { id: "l1", type: "AmbientLight", tag: TAG_A, look: undefined },
    ]);

    expect(plan.updates).toEqual({});
    expect(plan.missing).toBe(3);
  });

  it("writes the whole look when the current one can't be read", () => {
    const plan = planApply(preset, [
      { id: "s1", type: "AmbientSound", tag: TAG_C, look: undefined },
    ]);

    expect(plan.updates.AmbientSound).toEqual([
      { _id: "s1", hidden: false, path: "a.ogg", volume: 1 },
    ]);
  });
});

describe("capturePreset", () => {
  it("records each tagged placeable's look once, stamped with the time", () => {
    const captured = capturePreset(
      [
        { id: "t1", type: "Tile", tag: TAG_A, look: shown },
        { id: "t2", type: "Tile", tag: TAG_A, look: hidden },
        { id: "w1", type: "Wall", tag: TAG_B, look: undefined },
      ],
      42,
    );

    expect(captured).toEqual({
      capturedAt: 42,
      entries: { [TAG_A]: { type: "Tile", look: shown } },
    });
  });

  it("records at most the limit of placeables", () => {
    const placed: Placed[] = Array.from(
      { length: MAX_ENTRIES + 3 },
      (_, i) => ({
        id: `w${String(i)}`,
        type: "Wall",
        tag: `W${String(i).padStart(15, "0")}`,
        look: { ds: 0 },
      }),
    );

    expect(Object.keys(capturePreset(placed, 1).entries)).toHaveLength(
      MAX_ENTRIES,
    );
  });
});

describe("summarize", () => {
  it("counts the preset's entries by type, and what is missing or doubled", () => {
    const summary = summarize(preset, [
      { id: "t1", type: "Tile", tag: TAG_A, look: shown },
      { id: "t2", type: "Tile", tag: TAG_A, look: shown },
      { id: "w1", type: "Wall", tag: TAG_B, look: { ds: 0 } },
    ]);

    expect(summary).toEqual({
      counts: { Tile: 1, Wall: 1, AmbientSound: 1 },
      missing: 1,
      duplicates: 1,
    });
  });
});
