import { describe, expect, it } from "vitest";
import {
  GIFT_CHARMS,
  MAX_GIFTS,
  giftFound,
  isGiftCharm,
  readGiftAnswer,
  readGifts,
} from "../../src/domain/gifts.ts";

describe("the Observatory's Eldritch Discovery", () => {
  it("finds a charm on an odd face only", () => {
    expect(giftFound(1)).toBe(true);
    expect(giftFound(2)).toBe(false);
    expect(giftFound(Number.NaN)).toBe(false);
  });

  it("knows the three charms it can give", () => {
    expect(GIFT_CHARMS).toEqual(["darkvision", "heroism", "vitality"]);
    expect(isGiftCharm("heroism")).toBe(true);
    expect(isGiftCharm("arcaneStudy")).toBe(false);
  });

  it("reads waiting choices with the cap", () => {
    const raw = Object.fromEntries(
      Array.from({ length: MAX_GIFTS + 2 }, (_, i) => [
        `g${String(i)}`,
        { id: `g${String(i)}`, facilityId: "f1", room: "Observatory", turn: 1 },
      ]),
    );
    expect(Object.keys(readGifts(raw))).toHaveLength(MAX_GIFTS);
  });
});

describe("readGiftAnswer", () => {
  const answer = {
    characterUuid: "Actor.owner1",
    choiceId: "g1",
    charm: "darkvision",
    targetUuid: "Actor.friend1",
  };

  it("reads a well-formed answer", () => {
    expect(readGiftAnswer(answer)).toEqual(answer);
  });

  it("refuses an unknown charm, a bad target or a bad id", () => {
    expect(readGiftAnswer({ ...answer, charm: "sanctum" })).toBeUndefined();
    expect(
      readGiftAnswer({ ...answer, targetUuid: "Item.x1" }),
    ).toBeUndefined();
    expect(readGiftAnswer({ ...answer, choiceId: "a b" })).toBeUndefined();
    expect(
      readGiftAnswer({ ...answer, characterUuid: "Actor.x.Item.y" }),
    ).toBeUndefined();
    expect(readGiftAnswer(null)).toBeUndefined();
  });
});
