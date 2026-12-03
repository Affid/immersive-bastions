import {
  MAX_LINES,
  type DeliveredLine,
  type TurnDays,
} from "./turn-log-read.ts";
import type { TurnSummary } from "./turn-summary.ts";

/**
 * What the days of a bastion turn did before its end (docs/PLAN.md 7.1):
 * in calendar mode orders finish at midnight, outside the turn's end the
 * log records. The active GM's client adds each day to a record on the
 * bastion actor; the turn's end puts the record's lines in its entry.
 */

/** Delivered lines, the same item summed, at most `MAX_LINES`. */
function mergeDelivered(
  first: readonly DeliveredLine[],
  then: readonly DeliveredLine[],
): DeliveredLine[] {
  const merged = [...first, ...then].reduce<Map<string, number>>(
    (sums, d) =>
      new Map(sums).set(d.name, (sums.get(d.name) ?? 0) + d.quantity),
    new Map(),
  );
  return [...merged]
    .slice(0, MAX_LINES)
    .map(([name, quantity]) => ({ name, quantity }));
}

/** Two sets of lines, the first first, gold summed. */
function joined(first: TurnDays, then: TurnDays): TurnDays {
  return {
    completed: [...first.completed, ...then.completed].slice(0, MAX_LINES),
    delivered: mergeDelivered(first.delivered, then.delivered),
    gold: {
      in: first.gold.in + then.gold.in,
      out: first.gold.out + then.gold.out,
    },
  };
}

/** The record with a day added after the days before it. */
export function addDay(record: TurnDays | undefined, day: TurnDays): TurnDays {
  return record ? joined(record, day) : day;
}

/**
 * A turn's end with its days' lines first; one that moved no days is
 * marked, so the History tab knows its days are in.
 */
export function withDays(
  summary: TurnSummary,
  days: TurnDays | undefined,
): TurnSummary {
  const lines = days ? joined(days, summary) : {};
  return {
    ...summary,
    ...lines,
    ...(summary.days === 0 ? { withDays: true } : {}),
  };
}
