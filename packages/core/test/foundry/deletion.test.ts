import { afterEach, describe, expect, it } from "vitest";
import { deletion, replacement } from "../../src/foundry/deletion.ts";
import { DELETED, replacementOf } from "../deletion-stand-in.ts";
import { FakeActor } from "../fakes.ts";

const M = "immersive-bastions";
const g = globalThis as { _del?: unknown; _replace?: unknown };

describe("deletion", () => {
  const marker = g._del;
  afterEach(() => {
    g._del = marker;
  });

  it("gives Foundry's own marker", () => {
    expect(deletion()).toBe(DELETED);
  });

  it("throws when Foundry gave no marker, rather than write a wrong value", () => {
    Reflect.deleteProperty(g, "_del");
    expect(() => deletion()).toThrow(/_del/);
    g._del = null;
    expect(() => deletion()).toThrow(/_del/);
  });
});

describe("replacement", () => {
  const maker = g._replace;
  afterEach(() => {
    g._replace = maker;
  });

  it("wraps the value with Foundry's own replacement", () => {
    expect(replacementOf(replacement({ default: 0 }))).toEqual({
      value: { default: 0 },
    });
  });

  it("throws when Foundry gave no replacement, rather than merge", () => {
    Reflect.deleteProperty(g, "_replace");
    expect(() => replacement({})).toThrow(/_replace/);
  });
});

describe("the fakes, given the marker", () => {
  it("delete a dotted key, and keep its neighbours", async () => {
    // Arrange
    const actor = new FakeActor({
      flags: { [M]: { orderHolds: { a: 1, b: 2 } } },
    });

    // Act
    await actor.update({ [`flags.${M}.orderHolds.a`]: deletion() });

    // Assert
    expect(actor.getFlag(M, "orderHolds")).toEqual({ b: 2 });
  });

  it("refuse it inside ownership, as Foundry v14's validation does", () => {
    const actor = new FakeActor({ ownership: { default: 0, u1: 3, u2: 2 } });

    expect(() =>
      actor.update({ ownership: { default: 0, u2: deletion() } }),
    ).toThrow(/ownership/);
  });

  it("replace ownership whole with Foundry's replacement", async () => {
    const actor = new FakeActor({ ownership: { default: 0, u1: 3, u2: 2 } });

    await actor.update({ ownership: replacement({ default: 0, u1: 3 }) });

    expect(actor.ownership).toEqual({ default: 0, u1: 3 });
  });

  it("delete the flag unsetFlag names, as Foundry does with the marker", async () => {
    const actor = new FakeActor({ flags: { [M]: { visits: { a: 1, b: 2 } } } });

    await actor.unsetFlag(M, "visits.a");

    expect(actor.getFlag(M, "visits")).toEqual({ b: 2 });
  });
});

describe("the fakes, given an old key", () => {
  it("refuse it, so no deprecated key slips back in", () => {
    const actor = new FakeActor({ flags: { [M]: { visits: { a: 1 } } } });

    expect(() => actor.update({ [`flags.${M}.visits.-=a`]: null })).toThrow(
      /Deprecated key "-=a"/,
    );
    expect(() => actor.update({ [`flags.${M}.==visits`]: {} })).toThrow(
      /Deprecated key "==visits"/,
    );
    expect(() => actor.update({ [`flags.${M}.-=visits.a`]: 1 })).toThrow(
      /Deprecated key "-=visits"/,
    );
  });
});
