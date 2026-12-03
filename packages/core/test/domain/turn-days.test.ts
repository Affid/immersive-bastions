import { describe, expect, it } from "vitest";
import { addDay, withDays } from "../../src/domain/turn-days.ts";
import type { TurnDays } from "../../src/domain/turn-log-read.ts";
import type { TurnSummary } from "../../src/domain/turn-summary.ts";

const smithy = { facilityId: "smithy1", name: "Smithy", order: "craft" };
const garden = { facilityId: "garden1", name: "Garden", order: "harvest" };

const day = (over: Partial<TurnDays> = {}): TurnDays => ({
  completed: [smithy],
  delivered: [{ name: "Longsword", quantity: 1 }],
  gold: { in: 10, out: 0 },
  ...over,
});

const summary = (over: Partial<TurnSummary> = {}): TurnSummary => ({
  turn: 4,
  at: 100,
  days: 0,
  mode: "orders",
  completed: [garden],
  delivered: [{ name: "Rations", quantity: 100 }],
  gold: { in: 0, out: 30 },
  ...over,
});

describe("addDay", () => {
  it("starts the record with the first day", () => {
    // Act
    const record = addDay(undefined, day());

    // Assert
    expect(record).toEqual(day());
  });

  it("adds a day's lines after the others, summing the same item and the gold", () => {
    // Act
    const record = addDay(
      day(),
      day({
        completed: [garden],
        delivered: [
          { name: "Longsword", quantity: 2 },
          { name: "Rations", quantity: 50 },
        ],
        gold: { in: 5, out: 20 },
      }),
    );

    // Assert
    expect(record).toEqual({
      completed: [smithy, garden],
      delivered: [
        { name: "Longsword", quantity: 3 },
        { name: "Rations", quantity: 50 },
      ],
      gold: { in: 15, out: 20 },
    });
  });

  it("keeps at most 30 lines of each kind", () => {
    // Arrange
    const many = Array.from({ length: 20 }, (_, i) => ({
      facilityId: `f${String(i)}`,
      name: `Room ${String(i)}`,
      order: "craft",
    }));
    const items = Array.from({ length: 20 }, (_, i) => ({
      name: `Item ${String(i)}`,
      quantity: 1,
    }));
    const other = items.map((d) => ({ ...d, name: `Other ${d.name}` }));

    // Act
    const record = addDay(
      day({ completed: many, delivered: items }),
      day({ completed: many, delivered: other }),
    );

    // Assert
    expect(record.completed).toHaveLength(30);
    expect(record.delivered).toHaveLength(30);
    expect(record.delivered[0]).toEqual({ name: "Item 0", quantity: 1 });
  });
});

describe("withDays", () => {
  it("puts the days' lines first and adds their gold", () => {
    // Act
    const entry = withDays(summary(), day());

    // Assert
    expect(entry.completed).toEqual([smithy, garden]);
    expect(entry.delivered).toEqual([
      { name: "Longsword", quantity: 1 },
      { name: "Rations", quantity: 100 },
    ]);
    expect(entry.gold).toEqual({ in: 10, out: 30 });
  });

  it("marks a turn's end that moved no days, with or without a record", () => {
    // Act / Assert
    expect(withDays(summary(), day()).withDays).toBe(true);
    expect(withDays(summary(), undefined)).toEqual({
      ...summary(),
      withDays: true,
    });
    expect(withDays(summary({ days: 7 }), undefined)).toEqual(
      summary({ days: 7 }),
    );
  });

  it("sums the same item delivered on a day and at the turn's end", () => {
    // Act
    const entry = withDays(
      summary({ delivered: [{ name: "Longsword", quantity: 2 }] }),
      day(),
    );

    // Assert
    expect(entry.delivered).toEqual([{ name: "Longsword", quantity: 3 }]);
  });
});
