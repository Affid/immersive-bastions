import { MODULE_ID } from "../constants.ts";
import { isEventKind } from "../domain/events.ts";
import type { RunHold } from "./event-held.ts";
import {
  AVAILABILITIES,
  presenceFor,
  readWeeks,
  type Availability,
  type StopChoice,
} from "../domain/run.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { FLAG } from "./flags.ts";
import type { RunOwner, StopInfo } from "./run-issue.ts";
import { summaryCardData } from "./run-summary.ts";
import {
  playWeek,
  type RunEvent,
  type WeekContext,
  type WeekDeps,
  type WeekRecord,
} from "./run-week.ts";
import { setPresence } from "./turn-engine.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

export type RunnerDeps = Omit<WeekDeps, "ask" | "timePassage" | "waitUntil"> & {
  readonly delay: (ms: number) => Promise<void>;
  /**
   * After a week: the GM answers the event choices it left, those not
   * among the choices open before it (docs/PLAN.md 8.7).
   */
  readonly settleChoices?: (
    characters: readonly ActorDocument[],
    before: ReadonlySet<string>,
  ) => Promise<"go" | "stop">;
};

/** What a run needs from the running Foundry and dnd5e. */
export interface LiveRun {
  readonly calendar: () => boolean;
  readonly advanceClock: (seconds: number) => Promise<unknown>;
  readonly recordTurn: () => Promise<unknown>;
  readonly delay: (ms: number) => Promise<void>;
  /** A dialog with buttons: the action picked, or null when it's closed. */
  readonly choose: (
    title: string,
    content: string,
    buttons: readonly { readonly action: string; readonly label: string }[],
  ) => Promise<string | null>;
}

export interface RunRequest {
  /** From the form: checked to be 1 to MAX_WEEKS. */
  readonly weeks: unknown;
  /** Manual mode: also move the game clock (docs/PLAN.md 13, item 13). */
  readonly moveClock: boolean;
  /** The clock moved already, outside a run: play the missed weeks. */
  readonly timePassed?: boolean;
  readonly owners: readonly {
    readonly characterUuid: string;
    readonly availability: Availability;
  }[];
}

/** The run window's side: the GM's answers and the run's progress. */
export interface RunUi {
  readonly ask: (stop: StopInfo) => Promise<StopChoice>;
  readonly progress: (week: number, weeks: number) => void;
  /** The GM asked to stop once the current week is played. */
  readonly stopRequested: () => boolean;
}

export type RunResult =
  | { readonly kind: "done" | "stopped"; readonly weeks: number }
  | { readonly kind: "failed"; readonly weeks: number; readonly error: unknown }
  | { readonly kind: "busy" | "forbidden" | "invalid" };

export interface Runner {
  run(request: RunRequest, ui: RunUi): Promise<RunResult>;
  isRunning(): boolean;
  /**
   * An event held while a run plays: counted for the summary, asked in the
   * run's dialog, and carded only if still open when the run ends.
   */
  readonly holdInRun: RunHold;
  /** Listens for events, dnd5e's turn cards and its time passage. */
  install(hooks: HookBus): void;
}

interface TimePassedConfig {
  create: boolean;
  data: { system?: { changes?: readonly unknown[]; bastion?: unknown } };
}

const POLL_MS = 100;
/** 30 seconds of polling, for deliveries to finish. */
const MAX_POLLS = 300;
const TIME_PASSAGE_TIMEOUT_MS = 30_000;

type Records = ReadonlyMap<string, readonly WeekRecord[]>;

function ownersOf(request: RunRequest, deps: RunnerDeps): readonly RunOwner[] {
  return request.owners.flatMap((o) => {
    const found = deps.port.fromUuidSync(o.characterUuid) as
      ActorDocument | undefined;
    if (found?.type !== "character" || !findBastionActor(found, deps.port))
      return [];
    const availability = AVAILABILITIES.includes(o.availability)
      ? o.availability
      : "present";
    return [{ character: found, availability }];
  });
}

/** The owners' open event choices, by id, before a week plays. */
function openChoiceIds(
  owners: readonly RunOwner[],
  deps: RunnerDeps,
): ReadonlySet<string> {
  return new Set(
    owners.flatMap(({ character }) => {
      const bastion = findBastionActor(character, deps.port);
      return bastion ? Object.keys(readEventChoices(bastion)) : [];
    }),
  );
}

function append(
  records: Records,
  week: ReadonlyMap<string, WeekRecord>,
): Records {
  return new Map([
    ...records,
    ...[...week].map(([uuid, record]): [string, readonly WeekRecord[]] => [
      uuid,
      [...(records.get(uuid) ?? []), record],
    ]),
  ]);
}

async function postSummaries(
  owners: readonly RunOwner[],
  records: Records,
  deps: RunnerDeps,
): Promise<void> {
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  for (const { character } of owners) {
    const weeks = records.get(character.uuid) ?? [];
    if (weeks.length === 0) continue;
    await deps.port.createChatMessage(
      summaryCardData(character, weeks, deps.recipients(character), l),
    );
  }
}

/** dnd5e's "a bastion turn has passed" reminder means nothing in a run. */
function quietReminder(config: TimePassedConfig): void {
  const { system } = config.data;
  if (system?.bastion === undefined) return;
  // dnd5e's hook hands over its message config for changes like this.
  Reflect.deleteProperty(system, "bastion");
  config.create = (system.changes?.length ?? 0) > 0;
}

/**
 * What one run keeps while it plays: the events seen, the clock's waiter,
 * and the cards of events held during it, posted when it ends.
 */
interface Session {
  /** The characters the run plays for, by uuid. */
  readonly owners: ReadonlySet<string>;
  events: ReadonlyMap<string, readonly RunEvent[]>;
  passage: (() => void) | undefined;
  deferred: readonly (() => Promise<void>)[];
}

function noteEvent(session: Session, uuid: string, event: RunEvent): void {
  session.events = new Map([
    ...session.events,
    [uuid, [...(session.events.get(uuid) ?? []), event]],
  ]);
}

/** Held events still open when the run ends get their GMs' cards now. */
async function postDeferred(session: Session, deps: RunnerDeps): Promise<void> {
  for (const post of session.deferred) await post().catch(deps.onError);
}

function takeEvents(
  session: Session,
): ReadonlyMap<string, readonly RunEvent[]> {
  const { events } = session;
  session.events = new Map();
  return events;
}

/** The waits a week needs, on this run's session. */
function waits(
  session: Session,
  deps: RunnerDeps,
): Pick<WeekDeps, "timePassage" | "waitUntil"> {
  return {
    waitUntil: async (test, what) => {
      for (let i = 0; i < MAX_POLLS; i += 1) {
        if (test()) return;
        await deps.delay(POLL_MS);
      }
      throw new Error(`Waited too long for ${what}`);
    },
    timePassage: () =>
      new Promise<void>((resolve, reject) => {
        session.passage = resolve;
        deps
          .delay(TIME_PASSAGE_TIMEOUT_MS)
          .then(() => {
            reject(new Error("dnd5e's time passage didn't finish"));
          })
          .catch(reject);
      }),
  };
}

async function playRun(
  request: RunRequest,
  weeks: number,
  ui: RunUi,
  session: Session,
  deps: RunnerDeps,
): Promise<RunResult> {
  const owners = ownersOf(request, deps);
  let records: Records = new Map();
  let played = 0;
  try {
    for (const o of owners)
      await setPresence(o.character, presenceFor(o.availability), deps);
    const ctx: WeekContext = {
      owners,
      moveClock: request.moveClock,
      timePassed: request.timePassed === true,
      takeEvents: () => takeEvents(session),
    };
    const weekDeps: WeekDeps = {
      ...deps,
      ...waits(session, deps),
      ask: ui.ask,
    };
    for (let week = 1; week <= weeks; week += 1) {
      if (ui.stopRequested()) return { kind: "stopped", weeks: played };
      ui.progress(week, weeks);
      const before = openChoiceIds(owners, deps);
      const result = await playWeek(week, ctx, weekDeps);
      records = append(records, result.records);
      if (result.stop) return { kind: "stopped", weeks: played };
      played = week;
      const characters = owners.map((o) => o.character);
      if ((await deps.settleChoices?.(characters, before)) === "stop")
        return { kind: "stopped", weeks: played };
    }
    return { kind: "done", weeks: played };
  } catch (error: unknown) {
    return { kind: "failed", weeks: played, error };
  } finally {
    await postSummaries(owners, records, deps).catch(deps.onError);
    await postDeferred(session, deps);
  }
}

function listen(hooks: HookBus, session: () => Session | undefined): void {
  hooks.on("createChatMessage", (message: ChatMessageDocument) => {
    const current = session();
    const card = message.getFlag(MODULE_ID, FLAG.card);
    if (!current || (card !== "event" && card !== "held")) return;
    // Only the GM's own cards: a player could post one with these flags.
    if (message.author?.isGM !== true) return;
    const uuid = message.getFlag(MODULE_ID, "actorUuid");
    const kind = message.getFlag(MODULE_ID, "event");
    if (typeof uuid !== "string" || !isEventKind(kind)) return;
    noteEvent(current, uuid, { kind, held: card === "held" });
  });
  // The run's summary cards take the place of dnd5e's (docs/PLAN.md 13, item 14).
  hooks.on("preCreateChatMessage", (message: { type?: string }) =>
    session() && message.type === "bastionTurn" ? false : undefined,
  );
  hooks.on("dnd5e.preCreateTimePassedMessage", (config: TimePassedConfig) => {
    const current = session();
    if (!current) return;
    quietReminder(config);
    current.passage?.();
    current.passage = undefined;
  });
}

/**
 * Plays several weeks at once (docs/PLAN.md 8.1): one run at a
 * time, on the active GM's client. Weeks played stay played; the summary
 * cards cover them even when the run stops or fails (docs/PLAN.md 13, item 14).
 */
export function createRunner(deps: RunnerDeps): Runner {
  let session: Session | undefined;
  return {
    run: async (request, ui) => {
      if (!deps.port.isActiveGM()) return { kind: "forbidden" };
      if (session) return { kind: "busy" };
      const weeks = readWeeks(request.weeks);
      const owners = ownersOf(request, deps);
      if (weeks === undefined || owners.length === 0)
        return { kind: "invalid" };
      const mine: Session = {
        owners: new Set(owners.map((o) => o.character.uuid)),
        events: new Map(),
        passage: undefined,
        deferred: [],
      };
      session = mine;
      try {
        return await playRun(request, weeks, ui, mine, deps);
      } finally {
        session = undefined;
      }
    },
    isRunning: () => session !== undefined,
    holdInRun: (characterUuid, kind, post) => {
      // Another character's event (a macro's roll) gets its card at once.
      if (!session?.owners.has(characterUuid)) return false;
      noteEvent(session, characterUuid, { kind, held: true });
      session.deferred = [...session.deferred, post];
      return true;
    },
    install: (hooks) => {
      listen(hooks, () => session);
    },
  };
}
