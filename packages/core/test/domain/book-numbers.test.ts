import { describe, expect, it } from "vitest";
import {
  bookDefenders,
  bookHirelings,
  bookOrder,
} from "../../src/domain/book-numbers.ts";

describe("bookOrder", () => {
  it("prices the Tournament Field's Empower with its prizes and 14 days", () => {
    expect(
      bookOrder("order-of-the-gauntlet-tournament-field", "empower"),
    ).toEqual({ gold: 2000, days: 14 });
  });

  it("gives the Noble Residence's Recruit 14 days and no gold", () => {
    expect(bookOrder("lords-alliance-noble-residence", "recruit")).toEqual({
      gold: 0,
      days: 14,
    });
  });

  it("leaves a book room's other orders to dnd5e's rules", () => {
    expect(
      bookOrder("order-of-the-gauntlet-tournament-field", "enlarge"),
    ).toBeUndefined();
  });

  it("leaves other rooms alone", () => {
    expect(bookOrder("harper-hideout", "empower")).toBeUndefined();
    expect(bookOrder("smithy", "craft")).toBeUndefined();
    expect(bookOrder("constructor", "empower")).toBeUndefined();
  });
});

describe("bookHirelings", () => {
  it("gives the Amethyst Dragon Den the one hireling its item lacks, at any size", () => {
    expect(bookHirelings("amethyst-dragon-den", "cramped")).toBe(1);
    expect(bookHirelings("amethyst-dragon-den", "vast")).toBe(1);
  });

  it("gives a Vast Museum three hirelings", () => {
    expect(bookHirelings("museum", "vast")).toBe(3);
    expect(bookHirelings("museum", "roomy")).toBeUndefined();
  });

  it("has no number for other rooms", () => {
    expect(bookHirelings("harper-hideout", "roomy")).toBeUndefined();
    expect(bookHirelings("toString", "roomy")).toBeUndefined();
    expect(bookHirelings("museum", "toString")).toBeUndefined();
  });
});

describe("bookDefenders", () => {
  it("gives the Red Wizard Necropolis the book's eight places", () => {
    expect(bookDefenders("red-wizard-necropolis")).toBe(8);
  });

  it("has no number for other rooms", () => {
    expect(bookDefenders("barrack")).toBeUndefined();
    expect(bookDefenders("amethyst-dragon-den")).toBeUndefined();
    expect(bookDefenders("toString")).toBeUndefined();
  });
});
