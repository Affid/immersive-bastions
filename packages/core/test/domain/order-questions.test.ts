import { describe, expect, it } from "vitest";
import { NOBLE_RESIDENCE } from "../../src/domain/faerun-rooms.ts";
import {
  asksQuestion,
  questionDays,
  questionFits,
  questionKinds,
} from "../../src/domain/order-questions.ts";
import { asksNote } from "../../src/domain/research.ts";

describe("questionKinds", () => {
  it("asks research's note, and the Noble Residence's news at its Recruit", () => {
    expect(questionKinds("library", "research")).toEqual(["lore"]);
    expect(questionKinds("trophyRoom", "research")).toEqual([
      "lore",
      "trinket",
    ]);
    expect(questionKinds(NOBLE_RESIDENCE, "recruit")).toEqual(["news"]);
  });

  it("asks the Inquisitive Agency whom to watch, for a bastion turn's days", () => {
    expect(questionKinds("inquisitive-agency", "research")).toEqual(["watch"]);
    expect(questionKinds("museum", "research")).toEqual(["lore"]);
    expect(questionDays("inquisitive-agency", "research", 7)).toBe(7);
    expect(
      questionFits("inquisitive-agency", "research", {
        kind: "watch",
        person: "Ilyan",
      }),
    ).toBe(true);
  });

  it("asks nothing for other orders or rooms", () => {
    expect(questionKinds(NOBLE_RESIDENCE, "research")).toEqual([]);
    expect(questionKinds("library", "recruit")).toEqual([]);
    expect(questionKinds("barrack", "recruit")).toEqual([]);
    expect(asksQuestion("smithy", "craft")).toBe(false);
  });

  it("leaves the research outcome to research alone", () => {
    expect(asksQuestion(NOBLE_RESIDENCE, "recruit")).toBe(true);
    expect(asksNote(NOBLE_RESIDENCE, "recruit")).toBe(false);
  });
});

describe("questionFits and questionDays", () => {
  const news = { kind: "news", who: "Zara", place: "Waterdeep" } as const;

  it("fits research's notes to the room that asks for them", () => {
    const vecna = { kind: "lore", topic: "Vecna" } as const;
    expect(questionFits("trophyRoom", "research", { kind: "trinket" })).toBe(
      true,
    );
    expect(questionFits("archive", "research", vecna)).toBe(true);
    expect(questionFits("library", "research", { kind: "trinket" })).toBe(
      false,
    );
    expect(questionFits("pub", "research", vecna)).toBe(false);
  });

  it("fits a note of a kind the order asks for", () => {
    expect(questionFits(NOBLE_RESIDENCE, "recruit", news)).toBe(true);
    expect(questionFits("library", "research", news)).toBe(false);
    expect(
      questionFits(NOBLE_RESIDENCE, "recruit", { kind: "lore", topic: "x" }),
    ).toBe(false);
  });

  it("issues the book's days, or a bastion turn's", () => {
    expect(questionDays(NOBLE_RESIDENCE, "recruit", 7)).toBe(14);
    expect(questionDays("library", "research", 7)).toBe(7);
  });
});
