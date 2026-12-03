import { describe, expect, it } from "vitest";
import en from "../../lang/en.json";
import { BOOK_ROOMS, bookOf } from "../../src/domain/book-rooms.ts";
import { aboutKey, ABOUT_SUBTYPES } from "../../src/foundry/facility-about.ts";

const G = "immersive-bastions.guide.about";

describe("aboutKey", () => {
  it("names a special facility's line by its dnd5e subtype", () => {
    expect(aboutKey("special", "smithy")).toBe(`${G}.smithy`);
    expect(aboutKey("special", "warRoom")).toBe(`${G}.warRoom`);
  });

  it("has one line for every basic facility", () => {
    expect(aboutKey("basic", "bedroom")).toBe(`${G}.basic`);
    expect(aboutKey("basic", "")).toBe(`${G}.basic`);
  });

  it("has none for a subtype dnd5e doesn't list, such as homebrew", () => {
    expect(aboutKey("special", "dragonLair")).toBeUndefined();
    expect(aboutKey("special", "toString")).toBeUndefined();
    expect(aboutKey("other", "smithy")).toBeUndefined();
  });

  it("knows dnd5e's 29 special facilities, each with English", () => {
    const about: Readonly<Record<string, unknown>> =
      en["immersive-bastions"].guide.about;

    expect(ABOUT_SUBTYPES).toHaveLength(29);
    for (const subtype of [...ABOUT_SUBTYPES, "basic"])
      expect(typeof about[subtype]).toBe("string");
  });
});

describe("the setting books' rooms (docs/PLAN.md 8.13)", () => {
  const B = "immersive-bastions.books.about";

  it("names a book room's line by its kind", () => {
    expect(aboutKey("special", "harper-hideout")).toBe(`${B}.harper-hideout`);
    expect(aboutKey("special", "artificers-forge")).toBe(
      `${B}.artificers-forge`,
    );
  });

  it("knows the books' 18 rooms, each with English and its book", () => {
    const about: Readonly<Record<string, unknown>> =
      en["immersive-bastions"].books.about;
    const books: Readonly<Record<string, unknown>> =
      en["immersive-bastions"].books;

    expect(BOOK_ROOMS.size).toBe(18);
    for (const [kind, book] of BOOK_ROOMS) {
      expect(typeof about[kind]).toBe("string");
      expect(typeof books[book]).toBe("string");
    }
  });

  it("has no book for a DMG room", () => {
    expect(bookOf("smithy")).toBeUndefined();
    expect(bookOf("toString")).toBeUndefined();
    expect(bookOf("museum")).toBe("efa");
  });
});
