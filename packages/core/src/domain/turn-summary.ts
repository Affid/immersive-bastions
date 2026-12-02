import { isEventKind, type EventKind } from "./events.ts";
import type { ItemLook, Snapshot } from "./turn-diff.ts";
import type {
  CompletedLine,
  DeliveredLine,
  TurnLogEntry,
  TurnLogMode,
} from "./turn-log.ts";
import type { Coins } from "./turn-undo.ts";

/**
 * What a bastion turn did, for the turn log's History entry
 * (docs/PLAN-REVERT.md 3.7), read from the snapshots around it.
 */

export interface SummaryContext {
  /** World time, in seconds. */
  readonly at: number;
  readonly days: number;
  /** The Bastion Event's kind, from its card. */
  readonly event?: EventKind;
}

export type TurnSummary = Omit<TurnLogEntry, "undo" | "noUndo">;

type Rec = Readonly<Record<string, unknown>>;

const isRec = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const at = (value: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>((v, k) => (isRec(v) ? v[k] : undefined), value);

const MODES: readonly TurnLogMode[] = ["orders", "maintain", "undecided"];

function modeOf(was: Snapshot): TurnLogMode {
  const mode = at(was.flags, "turnRecord", "mode");
  return MODES.includes(mode as TurnLogMode)
    ? (mode as TurnLogMode)
    : "undecided";
}

/** Orders running before the turn that it finished. */
function completedOf(was: Snapshot, now: Snapshot): CompletedLine[] {
  return Object.entries(was.facilities).flatMap(([id, look]) => {
    const order = at(look.data, "system", "progress", "order");
    const max = at(look.data, "system", "progress", "max");
    const after = now.facilities[id];
    const orderNow = at(after?.data, "system", "progress", "order");
    if (typeof order !== "string" || order === "" || !after) return [];
    if (typeof max !== "number" || max <= 0 || orderNow !== "") return [];
    return [{ facilityId: id, name: look.name, order }];
  });
}

function deliveredIn(
  was: Readonly<Record<string, ItemLook>>,
  now: Readonly<Record<string, ItemLook>>,
): DeliveredLine[] {
  const made = Object.entries(now)
    .filter(([id, l]) => was[id] === undefined && l.type !== "container")
    .map(([, l]) => ({ name: l.name, quantity: l.quantity }));
  const stacked = Object.entries(now).flatMap(([id, l]) => {
    const old = was[id];
    return old && l.quantity > old.quantity
      ? [{ name: l.name, quantity: l.quantity - old.quantity }]
      : [];
  });
  return [...made, ...stacked];
}

const CP: Readonly<Record<keyof Coins, number>> = {
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1,
};

const inCopper = (c: Coins): number =>
  (Object.keys(CP) as (keyof Coins)[]).reduce(
    (sum, k) => sum + c[k] * CP[k],
    0,
  );

function goldOf(was: Snapshot, now: Snapshot): TurnSummary["gold"] {
  const moves = [
    inCopper(now.purse) - inCopper(was.purse),
    inCopper(now.coins) - inCopper(was.coins),
  ];
  const gained = moves.filter((m) => m > 0).reduce((a, b) => a + b, 0);
  const spent = moves.filter((m) => m < 0).reduce((a, b) => a - b, 0);
  return { in: Math.round(gained / 100), out: Math.round(spent / 100) };
}

/**
 * A held event of this turn: a new choice, or one made earlier in the
 * turn, at Maintain (its turn is the GM's count before the turn's end).
 */
function heldOf(was: Snapshot, now: Snapshot): EventKind | undefined {
  const before = at(was.flags, "eventChoices");
  const choices = at(now.flags, "eventChoices");
  const turn = at(was.gm, "turn");
  const thisTurn = (id: string, c: unknown): boolean =>
    at(c, "kind") === "held" &&
    (!(isRec(before) && id in before) || at(c, "turn") === turn);
  const all = {
    ...(isRec(before) ? before : {}),
    ...(isRec(choices) ? choices : {}),
  };
  const event = at(
    Object.entries(all).find(([id, c]) => thisTurn(id, c))?.[1],
    "event",
  );
  return isEventKind(event) ? event : undefined;
}

export function summarize(
  was: Snapshot,
  now: Snapshot,
  context: SummaryContext,
): TurnSummary {
  const turn = at(now.gm, "turn");
  const held = heldOf(was, now);
  const event = held ?? context.event;
  return {
    turn:
      Number.isSafeInteger(turn) && (turn as number) >= 0
        ? (turn as number)
        : 0,
    at: context.at,
    days: context.days,
    mode: modeOf(was),
    ...(event ? { event } : {}),
    ...(held ? { held: true } : {}),
    completed: completedOf(was, now),
    delivered: [
      ...deliveredIn(was.bastionItems, now.bastionItems),
      ...deliveredIn(was.characterItems, now.characterItems),
    ],
    gold: goldOf(was, now),
  };
}
