import { describe, expect, it } from "vitest";
import { readHistory, type HeldChoice } from "../../src/domain/turn-history.ts";

const entry = (turn: number, extra: Record<string, unknown> = {}) => ({
  turn,
  at: turn * 604_800,
  days: 7,
  mode: "orders",
  completed: [{ facilityId: "smithy01", name: "Smithy", order: "craft" }],
  delivered: [{ name: "Longsword", quantity: 2 }],
  gold: { in: 120, out: 40 },
  ...extra,
});

const log = (...entries: ReturnType<typeof entry>[]) =>
  Object.fromEntries(entries.map((e) => [String(e.turn), e]));

const GM = { isGM: true };
const PLAYER = { isGM: false };

describe("readHistory", () => {
  it("lists the turns newest first", () => {
    // Arrange
    const raw = log(entry(9), entry(11), entry(10));

    // Act
    const history = readHistory(raw, [], PLAYER);

    // Assert
    expect(history.rows.map((r) => r.turn)).toEqual([11, 10, 9]);
    expect(history.rows[0]).toMatchObject({
      days: 7,
      mode: "orders",
      gold: { in: 120, out: 40 },
      completed: [{ name: "Smithy", order: "craft" }],
      delivered: [{ name: "Longsword", quantity: 2 }],
    });
  });

  it("names an event that wasn't held to everyone", () => {
    // Arrange
    const raw = log(entry(4, { mode: "maintain", event: "all-is-well" }));

    // Act
    const row = readHistory(raw, [], PLAYER).rows[0];

    // Assert
    expect(row?.event).toBe("all-is-well");
    expect(row?.held).toBeUndefined();
  });

  it("hides a held event's name from players, waiting or decided", () => {
    // Arrange
    const raw = log(
      entry(4, { event: "attack", held: true }),
      entry(5, { event: "treasure", held: true }),
    );
    const open: HeldChoice[] = [{ event: "treasure", turn: 4 }];

    // Act
    const rows = readHistory(raw, open, PLAYER).rows;

    // Assert
    expect(rows.map((r) => [r.turn, r.event, r.held])).toEqual([
      [5, undefined, "waits"],
      [4, undefined, "decided"],
    ]);
  });

  it("names a held event to the GM, waiting while its choice is open", () => {
    // Arrange
    const raw = log(entry(5, { event: "treasure", held: true }));

    // Act
    const waiting = readHistory(raw, [{ event: "treasure", turn: 4 }], GM);
    const other = readHistory(raw, [{ event: "attack", turn: 4 }], GM);
    const older = readHistory(raw, [{ event: "treasure", turn: 2 }], GM);

    // Assert
    expect(waiting.rows[0]).toMatchObject({
      event: "treasure",
      held: "waits",
    });
    expect(other.rows[0]?.held).toBe("decided");
    expect(older.rows[0]?.held).toBe("decided");
  });

  it("tells only the GM whether the newest turn can be undone", () => {
    // Arrange
    const raw = log(
      entry(3, { noUndo: "late" }),
      entry(4, { undo: { turn: 4 } }),
    );

    // Act
    const gm = readHistory(raw, [], GM).rows;
    const player = readHistory(raw, [], PLAYER).rows;

    // Assert
    expect(gm.map((r) => r.undo)).toEqual(["can", undefined]);
    expect(player.map((r) => r.undo)).toEqual([undefined, undefined]);
  });

  it("gives the GM the reason the newest turn can't be undone", () => {
    // Arrange
    const raw = log(entry(4, { noUndo: "big" }));

    // Act / Assert
    expect(readHistory(raw, [], GM).rows[0]?.undo).toBe("big");
    expect(readHistory(log(entry(4)), [], GM).rows[0]?.undo).toBeUndefined();
  });

  it("says from which turn on the turns are listed", () => {
    expect(readHistory(log(entry(8), entry(9)), [], GM).before).toBe(8);
    expect(readHistory(log(entry(1), entry(2)), [], GM).before).toBeUndefined();
    expect(readHistory({}, [], GM)).toEqual({ rows: [] });
  });

  it("leaves out malformed entries and reads nothing from a non-log", () => {
    // Arrange
    const raw = { ...log(entry(4)), "5": { ...entry(5), mode: "nap" } };

    // Act / Assert
    expect(readHistory(raw, [], GM).rows.map((r) => r.turn)).toEqual([4]);
    expect(readHistory("log", [], GM).rows).toEqual([]);
  });

  it("passes on that a calendar turn's entry holds its days' lines", () => {
    // Arrange
    const raw = log(
      entry(4, { days: 0 }),
      entry(5, { days: 0, withDays: true }),
    );

    // Act
    const history = readHistory(raw, [], PLAYER);

    // Assert
    expect(history.rows[0]?.withDays).toBe(true);
    expect(history.rows[1]?.withDays).toBeUndefined();
  });

  it("reads this bastion turn's days so far, for everyone", () => {
    // Arrange
    const days = {
      completed: [{ facilityId: "garden01", name: "Garden", order: "harvest" }],
      delivered: [],
      gold: { in: 0, out: 0 },
    };

    // Act
    const history = readHistory(log(entry(4)), [], PLAYER, days);

    // Assert
    expect(history.soFar).toEqual(days);
    expect(readHistory(log(entry(4)), [], GM).soFar).toBeUndefined();
    expect(readHistory({}, [], GM, "days").soFar).toBeUndefined();
  });
});
