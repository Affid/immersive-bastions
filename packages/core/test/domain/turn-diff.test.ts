import { describe, expect, it } from "vitest";
import {
  deepEqual,
  diffSnapshots,
  diffValues,
} from "../../src/domain/turn-diff.ts";
import {
  CARD,
  EFFECT,
  FAC,
  ITEM,
  JOURNAL,
  NEW_EFFECT,
  NEW_ITEM,
  NEW_STAFF,
  PAGE,
  after,
  before,
  coins,
} from "./turn-fixtures.ts";

describe("deepEqual", () => {
  it("compares plain data by value", () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual({ a: 1 }, [1])).toBe(false);
    expect(deepEqual(null, undefined)).toBe(false);
  });
});

describe("diffValues", () => {
  it("names each changed leaf, an added or removed part at its root", () => {
    // Arrange
    const was = { a: { b: 1, c: [1] }, gone: { x: 1 } };
    const now = { a: { b: 2, c: [1] }, added: { y: { z: 1 } } };

    // Act
    const changes = diffValues("bastion", was, now, "flags.immersive-bastions");

    // Assert
    expect(changes).toEqual([
      {
        doc: "bastion",
        path: "flags.immersive-bastions.a.b",
        before: 1,
        after: 2,
      },
      {
        doc: "bastion",
        path: "flags.immersive-bastions.gone",
        before: { x: 1 },
      },
      {
        doc: "bastion",
        path: "flags.immersive-bastions.added",
        after: { y: { z: 1 } },
      },
    ]);
  });

  it("treats arrays as whole values", () => {
    // Act
    const changes = diffValues("gm", { a: [1, 2] }, { a: [1, 3] }, "");

    // Assert
    expect(changes).toEqual([
      { doc: "gm", path: "a", before: [1, 2], after: [1, 3] },
    ]);
  });
});

describe("diffSnapshots", () => {
  it("records fields, coins, made and deleted documents and cards", () => {
    // Act
    const diff = diffSnapshots(before(), after(), 4);

    // Assert
    expect("record" in diff).toBe(true);
    if (!("record" in diff)) return;
    const { record } = diff;
    const paths = record.fields.map((f) => `${f.doc} ${f.path}`);
    expect(paths).toContain("bastion flags.immersive-bastions.ledger.e2");
    expect(paths).toContain("bastion flags.immersive-bastions.orderRecords");
    expect(paths).toContain(`facility:${FAC} system.progress.value`);
    expect(paths).toContain(`facility:${FAC} system.craft.item`);
    expect(paths).toContain(`item:bastion:${ITEM} system.quantity`);
    expect(paths).toContain("gm turn");
    expect(record.coins).toEqual([
      { doc: "bastion", before: coins(10), after: coins(40) },
    ]);
    expect(record.made.map((m) => m.doc)).toEqual([
      `item:bastion:${NEW_ITEM}`,
      `effect:${NEW_EFFECT}`,
      `staff:${NEW_STAFF}`,
      `page:${JOURNAL}.${PAGE}`,
    ]);
    expect(record.made[0]?.look).toEqual({
      name: "Longsword",
      quantity: 2,
      container: FAC,
    });
    expect(record.deleted).toEqual([
      {
        doc: `effect:${EFFECT}`,
        data: { _id: EFFECT, name: "Fortified", flags: {} },
      },
    ]);
    expect(record.cards).toEqual([CARD]);
    expect(record.turn).toBe(4);
  });

  it("can't undo a turn during which something else was deleted", () => {
    // Arrange
    const was = before();
    const now = { ...after(), bastionItems: {} };

    // Act
    const diff = diffSnapshots(was, now, 4);

    // Assert
    expect(diff).toEqual({ noUndo: "mixed" });
  });

  it("can't undo a turn whose record is too big", () => {
    // Arrange
    const now = after();
    const huge = {
      ...now,
      flags: { ...(now.flags as object), big: "x".repeat(70_000) },
    };

    // Act / Assert
    expect(diffSnapshots(before(), huge, 4)).toEqual({ noUndo: "big" });
  });

  it("records nothing for an unchanged bastion", () => {
    // Act
    const diff = diffSnapshots(before(), before(), 3);

    // Assert
    expect(diff).toEqual({
      record: {
        turn: 3,
        fields: [],
        coins: [],
        made: [],
        deleted: [],
        cards: [],
      },
    });
  });
});
