import { afterEach, describe, expect, it, vi } from "vitest";
import { liveWorldDate } from "../../src/foundry/history-date.ts";

const g = globalThis as Record<string, unknown>;

function dnd5eCalendar(date: string, format = vi.fn(() => "14 Mirtul 1492")) {
  g.game = {
    settings: { get: () => ({ formatters: { date } }) },
    time: { calendar: { format } },
  };
  g.CONFIG = {
    DND5E: {
      calendar: {
        formatters: [{ value: "monthDay", formatter: "formatMonthDay" }],
      },
    },
  };
  return format;
}

afterEach(() => {
  delete g.game;
  delete g.CONFIG;
});

describe("liveWorldDate", () => {
  it("formats a world time with the date format the user picked in dnd5e", () => {
    // Arrange
    const format = dnd5eCalendar("monthDay");

    // Act
    const date = liveWorldDate(86_400);

    // Assert
    expect(date).toBe("14 Mirtul 1492");
    expect(format).toHaveBeenCalledWith(86_400, "formatMonthDay");
  });

  it("gives no date without a known format or when formatting fails", () => {
    // Arrange / Act / Assert
    dnd5eCalendar("none");
    expect(liveWorldDate(1)).toBe("");
    dnd5eCalendar(
      "monthDay",
      vi.fn(() => {
        throw new Error("no such formatter");
      }),
    );
    expect(liveWorldDate(1)).toBe("");
    delete g.game;
    expect(liveWorldDate(1)).toBe("");
  });
});
