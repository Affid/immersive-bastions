import { describe, expect, it } from "vitest";
import {
  MAX_ADOPTED,
  ownershipBack,
  readAdoptedStaff,
  readOwnership,
} from "../../src/domain/adopted-staff.ts";

const USER = "abcdefghij123456";

describe("readOwnership", () => {
  it("reads users and the default at Foundry's levels", () => {
    expect(readOwnership({ default: 0, [USER]: 3 })).toEqual({
      default: 0,
      [USER]: 3,
    });
  });

  it.each([
    ["not an object", null],
    ["a level too high", { [USER]: 4 }],
    ["a fractional level", { [USER]: 1.5 }],
    ["a user id of the wrong shape", { "user.1": 2 }],
    [
      "too many users",
      Object.fromEntries(
        Array.from({ length: 70 }, (_, i) => [
          `u${String(i).padStart(15, "0")}`,
          1,
        ]),
      ),
    ],
  ])("refuses %s", (_label, raw) => {
    expect(readOwnership(raw)).toBeUndefined();
  });
});

describe("readAdoptedStaff", () => {
  it("reads each linked actor's ownership from before", () => {
    const raw = { actor1: { ownership: { default: 0 } } };
    expect(readAdoptedStaff(raw).get("actor1")).toEqual({ default: 0 });
  });

  it("drops unreadable entries and reads at most the limit", () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_ADOPTED + 3 }, (_, i) => [
        `a${String(i)}`,
        { ownership: { default: 0 } },
      ]),
    );
    const raw = { ...many, "bad.id": { ownership: {} }, other: { x: 1 } };
    const read = readAdoptedStaff(raw);
    expect(read.size).toBe(MAX_ADOPTED);
    expect(read.has("bad.id")).toBe(false);
    expect(read.has("other")).toBe(false);
  });

  it("reads nothing from nothing", () => {
    expect(readAdoptedStaff(undefined).size).toBe(0);
  });
});

describe("ownershipBack", () => {
  it("restores the levels from before and names the users to remove", () => {
    const now = { default: 0, [USER]: 3, player2abcdefgh1: 3 };
    expect(ownershipBack(now, { default: 0, [USER]: 2 })).toEqual({
      set: { default: 0, [USER]: 2 },
      remove: ["player2abcdefgh1"],
    });
  });
});
