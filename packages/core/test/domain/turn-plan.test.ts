import { describe, expect, it } from "vitest";
import { diffSnapshots, type Snapshot } from "../../src/domain/turn-diff.ts";
import { planUndo } from "../../src/domain/turn-plan.ts";
import type { UndoRecord } from "../../src/domain/turn-undo.ts";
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

function recordOf(): UndoRecord {
  const diff = diffSnapshots(before(), after(), 4);
  if (!("record" in diff)) throw new Error("no record");
  return diff.record;
}

describe("planUndo", () => {
  it("puts back every field, removes what was made, makes deleted again", () => {
    // Act
    const plan = planUndo(recordOf(), after());

    // Assert
    expect(plan.blockers).toEqual([]);
    expect(plan.fields).toContainEqual({
      doc: `facility:${FAC}`,
      path: "system.progress.value",
      value: 6,
    });
    expect(plan.fields).toContainEqual({
      doc: "bastion",
      path: "flags.immersive-bastions.ledger.e2",
    });
    expect(plan.fields).toContainEqual({
      doc: `item:bastion:${ITEM}`,
      path: "system.quantity",
      value: 1,
    });
    expect(plan.coins).toEqual([{ doc: "bastion", value: coins(10) }]);
    expect(plan.remove).toEqual([
      `item:bastion:${NEW_ITEM}`,
      `effect:${NEW_EFFECT}`,
      `staff:${NEW_STAFF}`,
      `page:${JOURNAL}.${PAGE}`,
    ]);
    expect(plan.restore.map((d) => d.doc)).toEqual([`effect:${EFFECT}`]);
    expect(plan.cards).toEqual([CARD]);
  });

  it("leaves a field already back as it was", () => {
    // Arrange
    const now = after();
    const facility = before().facilities[FAC];
    const back: Snapshot = {
      ...now,
      facilities: facility ? { [FAC]: facility } : {},
    };

    // Act
    const plan = planUndo(recordOf(), back);

    // Assert
    expect(plan.blockers).toEqual([]);
    expect(plan.fields.some((f) => f.doc === `facility:${FAC}`)).toBe(false);
  });

  it("blocks on a field changed since, a document gone or changed", () => {
    // Arrange
    const now = after();
    const changed: Snapshot = {
      ...now,
      facilities: {
        [FAC]: {
          name: "Smithy",
          data: {
            system: {
              progress: { value: 0, max: 7, order: "research", paid: false },
              craft: { item: null, quantity: 2 },
              disabled: false,
              defenders: { value: [] },
            },
            flags: { "immersive-bastions": {} },
          },
        },
      },
      bastionItems: {
        [ITEM]: { name: "Rope", type: "loot", quantity: 3, container: null },
      },
      staff: {
        ...now.staff,
        [NEW_STAFF]: {
          name: "Grizzly",
          flags: { role: "creature", ownerUuid: "B" },
        },
      },
    };

    // Act
    const plan = planUndo(recordOf(), changed);

    // Assert
    expect(plan.blockers).toContainEqual({
      kind: "changed",
      doc: `facility:${FAC}`,
      path: "system.progress.order",
    });
    expect(plan.blockers).toContainEqual({
      kind: "gone",
      doc: `item:bastion:${NEW_ITEM}`,
    });
    expect(plan.blockers).toContainEqual({
      kind: "changed",
      doc: `staff:${NEW_STAFF}`,
    });
  });

  it("still matches a renamed staff actor", () => {
    // Arrange
    const now = after();
    const renamed: Snapshot = {
      ...now,
      staff: {
        ...now.staff,
        [NEW_STAFF]: {
          name: "Grizzly",
          flags: { role: "creature", ownerUuid: "A" },
        },
      },
    };

    // Act / Assert
    expect(planUndo(recordOf(), renamed).blockers).toEqual([]);
  });

  it("gives coins back by the difference, and blocks below zero", () => {
    // Arrange
    const richer = { ...after(), purse: coins(100) };
    const spent = { ...after(), purse: coins(20) };

    // Act / Assert
    expect(planUndo(recordOf(), richer).coins).toEqual([
      { doc: "bastion", value: coins(70) },
    ]);
    expect(planUndo(recordOf(), spent).blockers).toEqual([
      { kind: "coins", doc: "bastion" },
    ]);
  });

  it("blocks on a card claimed since and skips one gone or an effect back", () => {
    // Arrange
    const now = after();
    const claimed = { ...now, cards: { [CARD]: { left: false } } };
    const gone: Snapshot = {
      ...now,
      cards: {},
      effects: { ...now.effects, ...before().effects },
    };

    // Act
    const one = planUndo(recordOf(), claimed);
    const two = planUndo(recordOf(), gone);

    // Assert
    expect(one.blockers).toEqual([{ kind: "claimed", doc: `card:${CARD}` }]);
    expect(two.blockers).toEqual([]);
    expect(two.cards).toEqual([]);
    expect(two.restore).toEqual([]);
  });

  it("blocks on a facility removed since", () => {
    // Arrange
    const now = { ...after(), facilities: {} };

    // Act
    const plan = planUndo(recordOf(), now);

    // Assert
    expect(plan.blockers).toContainEqual({
      kind: "gone",
      doc: `facility:${FAC}`,
    });
  });
});
