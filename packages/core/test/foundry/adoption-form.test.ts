import { describe, expect, it } from "vitest";
import { fieldName, requestsFrom } from "../../src/foundry/adoption-form.ts";

describe("requestsFrom", () => {
  it("gathers each character's decisions, leaving out what waits", () => {
    const fields = [
      { name: fieldName("o", "Actor.a", "smithy", "craft"), value: "paid" },
      { name: fieldName("o", "Actor.a", "lab", "craft"), value: "later" },
      { name: fieldName("c", "Actor.a", "m1"), value: "letGo" },
      { name: fieldName("s", "Actor.a", "Actor.guard"), value: "link" },
      { name: fieldName("s", "Actor.a", "Actor.pet"), value: "leave" },
      { name: fieldName("g", "Actor.a", "garden", "0"), value: "food" },
      { name: fieldName("g", "Actor.a", "garden", "1"), value: "herb" },
      { name: fieldName("g", "Actor.a", "small", "0"), value: "" },
      { name: fieldName("o", "Actor.b", "pub"), value: "later" },
    ];
    expect(requestsFrom(fields)).toEqual([
      {
        characterUuid: "Actor.a",
        orders: [{ facilityId: "smithy", order: "craft", choice: "paid" }],
        cards: [{ messageId: "m1", choice: "letGo" }],
        link: ["Actor.guard"],
        gardens: [{ facilityId: "garden", types: ["food", "herb"] }],
      },
    ]);
  });

  it("ignores lists it doesn't know", () => {
    expect(
      requestsFrom([
        { name: "other", value: "x" },
        { name: "o|Actor.a", value: "paid" },
      ]),
    ).toEqual([]);
  });
});
