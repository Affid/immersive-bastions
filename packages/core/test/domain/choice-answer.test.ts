import { describe, expect, it } from "vitest";
import {
  MAX_PICKS,
  answerFits,
  readAnswer,
  sentCount,
} from "../../src/domain/choice-answer.ts";

const pick = (index: number, facilityId = "barrack0000000001") => ({
  facilityId,
  index,
  actorUuid: "Actor.defender00000001",
});

describe("readAnswer", () => {
  it("reads a decline", () => {
    expect(readAnswer({ how: "decline" })).toEqual({ how: "decline" });
  });

  it("reads an apply, and nothing else it carries", () => {
    expect(readAnswer({ how: "apply", pick: 1 })).toEqual({ how: "apply" });
  });

  it("reads defenders sent, with guest mercenaries", () => {
    // Act
    const read = readAnswer({
      how: "send",
      picks: [pick(0), pick(2)],
      mercenaries: 1,
    });

    // Assert
    expect(read).toEqual({
      how: "send",
      picks: [pick(0), pick(2)],
      mercenaries: 1,
    });
  });

  it("reads a send with no mercenaries field as none", () => {
    expect(readAnswer({ how: "send", picks: [pick(0)] })).toEqual({
      how: "send",
      picks: [pick(0)],
      mercenaries: 0,
    });
  });

  it.each([
    ["nobody", { how: "send", picks: [], mercenaries: 0 }],
    ["the same slot twice", { how: "send", picks: [pick(1), pick(1)] }],
    ["a negative slot", { how: "send", picks: [pick(-1)] }],
    ["a fractional slot", { how: "send", picks: [pick(1.5)] }],
    ["a slot too far", { how: "send", picks: [pick(MAX_PICKS)] }],
    ["a bad room id", { how: "send", picks: [pick(0, "a b")] }],
    [
      "a bad actor uuid",
      {
        how: "send",
        picks: [{ facilityId: "f1", index: 0, actorUuid: "Item.x" }],
      },
    ],
    ["picks that aren't a list", { how: "send", picks: "all" }],
    [
      "negative mercenaries",
      { how: "send", picks: [pick(0)], mercenaries: -1 },
    ],
    [
      "too many mercenaries",
      { how: "send", picks: [], mercenaries: MAX_PICKS + 1 },
    ],
    [
      "too many picks",
      {
        how: "send",
        picks: Array.from({ length: MAX_PICKS + 1 }, (_, i) => pick(i % 60)),
      },
    ],
  ])("refuses a send of %s", (_label, raw) => {
    expect(readAnswer(raw)).toBeUndefined();
  });

  it("allows mercenaries alone", () => {
    expect(readAnswer({ how: "send", picks: [], mercenaries: 2 })).toEqual({
      how: "send",
      picks: [],
      mercenaries: 2,
    });
  });

  it("reads a picked potion and a picked spell, compendium uuids only", () => {
    // Arrange
    const potion = "Compendium.dnd5e.equipment24.Item.potionOfGrowth00";
    const spell = "Compendium.dnd5e.spells24.Item.phbsplMistyStep0";

    // Act / Assert
    expect(readAnswer({ how: "potion", itemUuid: potion })).toEqual({
      how: "potion",
      itemUuid: potion,
    });
    expect(readAnswer({ how: "scroll", spellUuid: spell })).toEqual({
      how: "scroll",
      spellUuid: spell,
    });
    expect(
      readAnswer({ how: "potion", itemUuid: "Actor.x.Item.y" }),
    ).toBeUndefined();
    expect(
      readAnswer({ how: "scroll", spellUuid: `Compendium.${"x".repeat(300)}` }),
    ).toBeUndefined();
  });

  it("reads which of Inner Peace's two events is taken", () => {
    expect(readAnswer({ how: "take", pick: 0 })).toEqual({
      how: "take",
      pick: 0,
    });
    expect(readAnswer({ how: "take", pick: 1 })).toEqual({
      how: "take",
      pick: 1,
    });
    expect(readAnswer({ how: "take", pick: 2 })).toBeUndefined();
  });

  it("refuses anything else", () => {
    expect(readAnswer(undefined)).toBeUndefined();
    expect(readAnswer({ how: "pay" })).toBeUndefined();
    expect(readAnswer("decline")).toBeUndefined();
  });
});

describe("answerFits", () => {
  it.each([
    ["opportunity", "decline", true],
    ["opportunity", "send", false],
    ["aid", "send", true],
    ["aid", "decline", true],
    ["aid", "take", false],
    ["discovery", "potion", true],
    ["discovery", "scroll", true],
    ["discovery", "decline", true],
    ["peace", "take", true],
    ["peace", "decline", false],
    ["bribe", "decline", true],
    ["bribe", "potion", false],
    ["held", "apply", true],
    ["held", "decline", true],
    ["held", "take", false],
    ["aid", "apply", false],
  ] as const)("a %s takes %s: %s", (kind, how, fits) => {
    expect(answerFits(kind, how)).toBe(fits);
  });
});

describe("sentCount", () => {
  it("counts the ticked slots and the mercenaries", () => {
    expect(
      sentCount({ how: "send", picks: [pick(0), pick(1)], mercenaries: 2 }),
    ).toBe(4);
  });
});
