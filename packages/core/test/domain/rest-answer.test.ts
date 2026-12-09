import { describe, expect, it } from "vitest";
import { readRestAction } from "../../src/domain/rest-answer.ts";

describe("readRestAction, a rest", () => {
  const rest = {
    characterUuid: "Actor.hero1",
    action: "rest",
    kind: "short",
    atBastion: true,
    slot: 3,
  };

  it("reads a rest with its box and slot", () => {
    expect(readRestAction(rest)).toEqual(rest);
    expect(
      readRestAction({ ...rest, kind: "long", atBastion: null, slot: null }),
    ).toEqual({ ...rest, kind: "long", atBastion: null, slot: null });
  });

  it("refuses a bad kind, box or slot", () => {
    expect(readRestAction({ ...rest, kind: "nap" })).toBeUndefined();
    expect(readRestAction({ ...rest, atBastion: "yes" })).toBeUndefined();
    expect(readRestAction({ ...rest, slot: 6 })).toBeUndefined();
    expect(readRestAction({ ...rest, slot: 0 })).toBeUndefined();
    expect(readRestAction({ ...rest, slot: 2.5 })).toBeUndefined();
    expect(
      readRestAction({ ...rest, characterUuid: "Item.x" }),
    ).toBeUndefined();
  });
});

describe("readRestAction, the Artificer's Forge", () => {
  const rest = {
    characterUuid: "Actor.hero1",
    action: "rest",
    kind: "long",
    atBastion: true,
    slot: null,
  };

  it("reads the items given one more charge, and none when left out", () => {
    expect(readRestAction({ ...rest, charged: ["wand1", "staff2"] })).toEqual({
      ...rest,
      charged: ["wand1", "staff2"],
    });
    expect(readRestAction(rest)).not.toHaveProperty("charged");
  });

  it("refuses a list that isn't item ids, or too long a list", () => {
    expect(readRestAction({ ...rest, charged: "wand1" })).toBeUndefined();
    expect(readRestAction({ ...rest, charged: ["a.b"] })).toBeUndefined();
    expect(readRestAction({ ...rest, charged: [7] })).toBeUndefined();
    const many = Array.from({ length: 101 }, (_, i) => `item${String(i)}`);
    expect(readRestAction({ ...rest, charged: many })).toBeUndefined();
  });
});

describe("readRestAction, the Observatory and the Theater", () => {
  it("reads a gift and a theater answer", () => {
    const gift = {
      characterUuid: "Actor.o1",
      action: "gift",
      choiceId: "g1",
      charm: "vitality",
      targetUuid: "Actor.o1",
    };
    expect(readRestAction(gift)).toEqual(gift);
    const theater = {
      characterUuid: "Actor.o1",
      action: "theater",
      choiceId: "t1",
      contributors: ["Actor.a1"],
      successes: 1,
    };
    expect(readRestAction(theater)).toEqual(theater);
  });

  it("refuses anything else", () => {
    expect(
      readRestAction({ characterUuid: "Actor.o1", action: "gift" }),
    ).toBeUndefined();
    expect(
      readRestAction({ characterUuid: "Actor.o1", action: "dance" }),
    ).toBeUndefined();
    expect(readRestAction(null)).toBeUndefined();
  });
});
