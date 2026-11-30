import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import type { BastionForecast } from "../domain/forecast.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { AdvanceOptions } from "./completions.ts";
import { outcomeText } from "./outcome-text.ts";
import { readLedger } from "./flags.ts";
import { roomHold } from "./room-store.ts";
import { readForecast } from "./forecast-read.ts";
import {
  issueOwner,
  type IssueDeps,
  type OwnerIssue,
  type RunOwner,
} from "./run-issue.ts";
import type { FoundryPort } from "./port.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

export interface WeekDeps extends IssueDeps {
  /** dnd5e's calendar mode: progress moves with the clock. */
  readonly calendar: () => boolean;
  /** dnd5e's `advanceAllFacilities`, as the module wraps it. */
  readonly advanceFacilities: (
    actor: ActorDocument,
    options: AdvanceOptions,
  ) => Promise<unknown>;
  readonly advanceClock: (seconds: number) => Promise<unknown>;
  /** Adds the turn to dnd5e's record of bastion turns, as its button does. */
  readonly recordTurn: () => Promise<unknown>;
  /** Resolves once dnd5e's next time passage is done; asked before the clock moves. */
  readonly timePassage: () => Promise<void>;
  /** Resolves once `test` holds; rejects, naming `what`, after a while. */
  readonly waitUntil: (test: () => boolean, what: string) => Promise<void>;
}

export interface WeekContext {
  readonly owners: readonly RunOwner[];
  readonly moveClock: boolean;
  /**
   * The clock moved already, outside a run (docs/PLAN.md 13, item 17): the clock stays,
   * and in calendar mode, where the rooms moved with it, no orders go out.
   */
  readonly timePassed: boolean;
  /** The Bastion Events rolled since the last call, by character uuid. */
  readonly takeEvents: () => ReadonlyMap<string, readonly RunEvent[]>;
}

/** An event a week rolled; a held one waits for a GM (PLAN.md 8.7). */
export interface RunEvent {
  readonly kind: EventKind;
  readonly held: boolean;
}

/**
 * An event's line on the summary card, which the owners read too: a held
 * event isn't named until a GM applies it.
 */
function eventLine(event: RunEvent, port: FoundryPort): string {
  return event.held
    ? port.localize(`${MODULE_ID}.events.held.inRun`)
    : port.localize(`${MODULE_ID}.events.names.${event.kind}`);
}

/** What one week did for one owner, for the summary card. */
export interface WeekRecord {
  readonly week: number;
  readonly issued: readonly string[];
  readonly completed: readonly string[];
  readonly paidGp: number;
  /** Bastion Events, by name. */
  readonly events: readonly string[];
  readonly notes: readonly string[];
  /** False when the run stopped before this week's turn was played. */
  readonly played: boolean;
}

export interface WeekResult {
  readonly records: ReadonlyMap<string, WeekRecord>;
  readonly stop: boolean;
}

const SECONDS_PER_DAY = 86_400;
const NO_ISSUE: OwnerIssue = { issued: [], notes: [], stop: false };

/** The ids of the bastion's entries already paid. */
function paidIds(
  character: ActorDocument,
  deps: WeekDeps,
): ReadonlySet<string> {
  const bastion = findBastionActor(character, deps.port);
  const ledger = bastion ? readLedger(bastion) : {};
  return new Set(
    Object.values(ledger)
      .filter((e) => e.status === "paid")
      .map((e) => e.id),
  );
}

/**
 * Gold paid during the week: entries paid now that weren't before, new
 * or older (a cost deferred to completion, or settled by the GM).
 */
function paidSince(
  character: ActorDocument,
  before: ReadonlySet<string>,
  deps: WeekDeps,
): number {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return 0;
  return Object.values(readLedger(bastion))
    .filter((e) => e.status === "paid" && !before.has(e.id))
    .reduce((sum, e) => sum + e.amountGp, 0);
}

const l =
  (deps: WeekDeps) => (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);

/** What completes this week, and the neglect warning the turn's end brings. */
function foreseen(forecast: BastionForecast | undefined, deps: WeekDeps) {
  const completed = (forecast?.rooms ?? []).flatMap((room) =>
    room.outcome.kind === "complete"
      ? [`${room.name}: ${outcomeText(room.outcome, l(deps))}`]
      : [],
  );
  const neglect =
    forecast && forecast.neglect !== "none" && !forecast.abandoned
      ? [deps.port.localize(`${MODULE_ID}.console.neglect.${forecast.neglect}`)]
      : [];
  return { completed, neglect };
}

function deliveriesDone(
  characters: readonly ActorDocument[],
  port: FoundryPort,
): boolean {
  return characters.every((c) =>
    c.items
      .filter(isFacility)
      .every((f) => roomHold(f as FacilityItem, port).pending.length === 0),
  );
}

/**
 * One bastion turn for everyone. Manual mode: dnd5e's advance per
 * character, as a turn, without its chat card. Calendar mode: the clock
 * moves the turn's days, dnd5e's daily progress finishes, then the turn
 * ends (duration 0). The run's marker lets back-to-back turns count.
 */
async function advanceWeek(ctx: WeekContext, deps: WeekDeps): Promise<void> {
  const days = deps.port.turnDays();
  const characters = ctx.owners.map((o) => o.character);
  const calendar = deps.calendar();
  // After a clock jump the days are behind us: only the turn's end is left.
  const moveTime = !ctx.timePassed;
  if (moveTime && calendar) {
    const passed = deps.timePassage();
    // Handled now too: if the clock fails, nothing awaits it, and its
    // time limit would reject it later with no one listening.
    passed.catch(() => undefined);
    await deps.advanceClock(days * SECONDS_PER_DAY);
    await passed;
    await deps.waitUntil(
      () => deliveriesDone(characters, deps.port),
      "deliveries",
    );
  } else if (moveTime && ctx.moveClock)
    await deps.advanceClock(days * SECONDS_PER_DAY);
  const options: AdvanceOptions = {
    duration: calendar ? 0 : days,
    summary: false,
    runWeek: true,
  };
  for (const character of characters)
    await deps.advanceFacilities(character, options);
  await deps.recordTurn();
}

function unplayed(
  week: number,
  ctx: WeekContext,
  issues: ReadonlyMap<string, OwnerIssue>,
): WeekResult {
  const records = ctx.owners.map((o): [string, WeekRecord] => {
    const issue = issues.get(o.character.uuid) ?? NO_ISSUE;
    return [
      o.character.uuid,
      {
        week,
        issued: issue.issued,
        completed: [],
        paidGp: 0,
        events: [],
        notes: issue.notes,
        played: false,
      },
    ];
  });
  return { records: new Map(records), stop: true };
}

/** One week: free rooms take their queued orders, then the turn is played. */
export async function playWeek(
  week: number,
  ctx: WeekContext,
  deps: WeekDeps,
): Promise<WeekResult> {
  const before = new Map(
    ctx.owners.map((o) => [o.character.uuid, paidIds(o.character, deps)]),
  );
  let issues: ReadonlyMap<string, OwnerIssue> = new Map();
  const issuing = !(ctx.timePassed && deps.calendar());
  for (const owner of issuing ? ctx.owners : []) {
    const issue = await issueOwner(owner, week, deps);
    issues = new Map([...issues, [owner.character.uuid, issue]]);
    if (issue.stop) return unplayed(week, ctx, issues);
  }
  const forecasts = new Map(
    ctx.owners.map((o) => [o.character.uuid, readForecast(o.character, deps)]),
  );
  ctx.takeEvents();
  await advanceWeek(ctx, deps);
  await deps.waitUntil(
    () =>
      deliveriesDone(
        ctx.owners.map((o) => o.character),
        deps.port,
      ),
    "deliveries",
  );
  const events = ctx.takeEvents();
  const records = ctx.owners.map((o): [string, WeekRecord] => {
    const uuid = o.character.uuid;
    const issue = issues.get(uuid) ?? NO_ISSUE;
    const { completed, neglect } = foreseen(forecasts.get(uuid), deps);
    return [
      uuid,
      {
        week,
        issued: issue.issued,
        completed,
        paidGp: paidSince(o.character, before.get(uuid) ?? new Set(), deps),
        events: (events.get(uuid) ?? []).map((e) => eventLine(e, deps.port)),
        notes: [...issue.notes, ...neglect],
        played: true,
      },
    ];
  });
  return { records: new Map(records), stop: false };
}
