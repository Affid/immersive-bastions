import { afterEach, describe, expect, it } from "vitest";
import { deletion } from "../../src/foundry/deletion.ts";
import { DELETED } from "../deletion-stand-in.ts";
import { FakeActor } from "../fakes.ts";

const M = "immersive-bastions";
const g = globalThis as { _del?: unknown };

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

  it("delete a nested key, as an ownership change does", async () => {
    const actor = new FakeActor({ ownership: { default: 0, u1: 3, u2: 2 } });

    await actor.update({ ownership: { default: 0, u2: deletion() } });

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
