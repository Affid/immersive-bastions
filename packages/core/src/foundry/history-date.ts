/**
 * A world time as dnd5e's calendar shows dates, in the date format the
 * user picked in dnd5e's calendar preferences, as dnd5e's calendar does
 * (docs/PLAN-HISTORY.md 3.1). Empty when there is no such format or the
 * world's calendar can't format it. In the Bastion window's chunk.
 */

interface Formatter {
  readonly value?: unknown;
  readonly formatter?: unknown;
}

interface Globals {
  readonly game?: {
    readonly settings?: { get?(scope: string, key: string): unknown };
    readonly time?: {
      readonly calendar?: { format?(time: number, how: string): unknown };
    };
  };
  readonly CONFIG?: {
    readonly DND5E?: {
      readonly calendar?: { readonly formatters?: readonly Formatter[] };
    };
  };
}

export function liveWorldDate(at: number): string {
  const g = globalThis as Globals;
  try {
    const prefs = g.game?.settings?.get?.("dnd5e", "calendarPreferences") as
      { formatters?: { date?: unknown } } | undefined;
    const chosen = prefs?.formatters?.date;
    const how = g.CONFIG?.DND5E?.calendar?.formatters?.find(
      (f) => f.value === chosen,
    )?.formatter;
    const calendar = g.game?.time?.calendar;
    if (typeof how !== "string" || !calendar?.format) return "";
    const date = calendar.format(at, how);
    return typeof date === "string" ? date : "";
  } catch {
    // A calendar without dnd5e's formatters: no date, as dnd5e shows none.
    return "";
  }
}
