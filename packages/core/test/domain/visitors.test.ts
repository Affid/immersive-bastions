import { describe, expect, it } from "vitest";
import {
  HARPER_HIDEOUT,
  NOBLE_RESIDENCE,
} from "../../src/domain/faerun-rooms.ts";
import {
  readDeparted,
  sentAway,
  visitorLeaves,
} from "../../src/domain/visitors.ts";

const running = (order: string, value = 0, max: number | null = 7) => ({
  order,
  value,
  max,
});

describe("visitorLeaves", () => {
  it("sends the Harper away while the Harper Hideout's Empower runs", () => {
    expect(visitorLeaves(HARPER_HIDEOUT, running("empower"))).toBe(true);
    expect(visitorLeaves(HARPER_HIDEOUT, running("empower", 6))).toBe(true);
  });

  it("sends nobody away from an idle room, another order or another room", () => {
    expect(visitorLeaves(HARPER_HIDEOUT, running("", 0, null))).toBe(false);
    expect(visitorLeaves(HARPER_HIDEOUT, running("maintain"))).toBe(false);
    expect(visitorLeaves("trainingArea", running("empower"))).toBe(false);
    expect(visitorLeaves("constructor", running("empower"))).toBe(false);
  });
});

describe("visitorLeaves, the Noble Residence", () => {
  it("sends the noble away in the Recruit's second week only", () => {
    expect(visitorLeaves(NOBLE_RESIDENCE, running("recruit", 7, 14))).toBe(
      true,
    );
    expect(visitorLeaves(NOBLE_RESIDENCE, running("recruit", 13, 14))).toBe(
      true,
    );
    expect(visitorLeaves(NOBLE_RESIDENCE, running("recruit", 6, 14))).toBe(
      false,
    );
    expect(visitorLeaves(NOBLE_RESIDENCE, running("empower", 7, 14))).toBe(
      false,
    );
  });
});

describe("readDeparted", () => {
  it("keeps the rooms marked with an issue time, and drops broken marks", () => {
    // Act
    const read = readDeparted({
      room1: 120,
      room2: 0,
      "bad id": 5,
      room3: "soon",
      room4: Number.NaN,
    });

    // Assert
    expect(read).toEqual({ room1: 120, room2: 0 });
    expect(readDeparted(null)).toEqual({});
    expect(readDeparted([1, 2])).toEqual({});
  });
});

describe("sentAway", () => {
  it("counts a mark for the order recorded at that time only", () => {
    const departed = { room1: 120 };

    expect(sentAway(departed, "room1", 120)).toBe(true);
    expect(sentAway(departed, "room1", 300)).toBe(false);
    expect(sentAway(departed, "room2", 120)).toBe(false);
    expect(sentAway(departed, "constructor", 120)).toBe(false);
  });
});
