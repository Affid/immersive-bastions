import { MODULE_ID } from "../constants.ts";
import { isEventKind, type EventKind } from "../domain/events.ts";
import { withDays } from "../domain/turn-days.ts";
import { diffSnapshots, type Snapshot } from "../domain/turn-diff.ts";
import {
  readTurnDays,
  TURN_DAYS_FLAG,
  TURN_LOG_FLAG,
} from "../domain/turn-log-read.ts";
import {
  addEntry,
  readTurnLog,
  type TurnLogEntry,
} from "../domain/turn-log.ts";
import { readUndo } from "../domain/turn-undo.ts";
import { summarize } from "../domain/turn-summary.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { deletion, replacement } from "./deletion.ts";
import { flag } from "./flags.ts";
import { pendingOf } from "./room-store.ts";
import type { Serializer } from "./serial.ts";
import { plain, readSnapshot, type SnapshotEnv } from "./turn-snapshot.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
} from "./types.ts";

/**
 * The turn log's writer (docs/PLAN-REVERT.md 3.2, 3.7), on the active
 * GM's client: a snapshot when a bastion turn's work starts, another once
 * it has settled (deliveries done, the character's queue empty), and an
 * entry with the summary and the undo record between them.
 */

export interface TurnLogEnv extends SnapshotEnv {
  readonly hooks: HookBus;
  /** The character's queue, where deliveries run. */
  readonly serial: Serializer;
  readonly onError: (error: unknown) => void;
  /** Waits; a timer in Foundry, at once in tests. */
  readonly wait: (ms: number) => Promise<void>;
}

export const TURN_LOG = TURN_LOG_FLAG;

/** How long the end waits for deliveries, as a run does. */
export const SETTLE_MS = 30_000;
const POLL_MS = 250;

interface Capture {
  readonly before: Snapshot;
  readonly at: number;
  readonly days: number;
  /** Bastion Events whose cards were posted during the turn. */
  readonly events: readonly EventKind[];
}

/** Turns being recorded, by character uuid. */
const open = new Map<string, Capture>();
/** Entries still being written, by character uuid. */
const closing = new Map<string, Promise<void>>();
let listening: HookBus | undefined;

/** Whether a character's turn is still being recorded. */
export function recording(characterUuid: string): boolean {
  return open.has(characterUuid);
}

/** Once the character's entries and days still being written are. */
export async function closed(characterUuid: string): Promise<void> {
  await closing.get(characterUuid);
}

/** A write the character's next capture waits for. */
export function closingWith(
  characterUuid: string,
  write: Promise<void>,
): Promise<void> {
  const done = write.finally(() => {
    if (closing.get(characterUuid) === done) closing.delete(characterUuid);
  });
  closing.set(characterUuid, done);
  return done;
}

function listen(hooks: HookBus): void {
  if (listening === hooks) return;
  listening = hooks;
  hooks.on("createChatMessage", (message: ChatMessageDocument) => {
    // Event cards come from the active GM's client; a player's aren't.
    if (message.author?.isGM !== true) return;
    if (message.getFlag(MODULE_ID, "card") !== "event") return;
    const event = message.getFlag(MODULE_ID, "event");
    const uuid = message.getFlag(MODULE_ID, "actorUuid");
    const capture = typeof uuid === "string" ? open.get(uuid) : undefined;
    if (capture && isEventKind(event))
      open.set(uuid as string, {
        ...capture,
        events: [...capture.events, event],
      });
  });
}

/**
 * Before the turn's work: the snapshot to compare with, once the entry of
 * the turn before (a run's last week) is written.
 */
export async function startTurnLog(
  character: ActorDocument,
  days: number,
  env: TurnLogEnv,
): Promise<void> {
  await closed(character.uuid);
  if (open.has(character.uuid)) return;
  const bastion = findBastionActor(character, env.port);
  if (!bastion) return;
  listen(env.hooks);
  open.set(character.uuid, {
    before: readSnapshot(character, bastion, env),
    at: env.port.worldTime(),
    days,
    events: [],
  });
}

function delivered(character: ActorDocument, env: TurnLogEnv): boolean {
  const bastion = findBastionActor(character, env.port);
  return character.items
    .filter(isFacility)
    .every((f) => pendingOf(bastion, f.id).length === 0);
}

/** Once the character's deliveries are done; false if they never were. */
export async function settled(
  character: ActorDocument,
  env: TurnLogEnv,
): Promise<boolean> {
  for (let waited = 0; waited < SETTLE_MS; waited += POLL_MS) {
    if (delivered(character, env)) return true;
    await env.wait(POLL_MS);
  }
  return delivered(character, env);
}

const LOG_PATH = `flags.${MODULE_ID}.${TURN_LOG}`;

/** The update that adds an entry, keeps 20 and the newest undo only. */
function logUpdate(bastion: ActorDocument, entry: TurnLogEntry): object {
  const change = addEntry(readTurnLog(flag(bastion, TURN_LOG)), entry);
  return {
    [`${LOG_PATH}.${String(entry.turn)}`]: replacement(plain(entry) as object),
    ...Object.fromEntries(
      change.drop.map((k) => [`${LOG_PATH}.${k}`, deletion()]),
    ),
    ...Object.fromEntries(
      change.stripUndo.map((k) => [`${LOG_PATH}.${k}.undo`, deletion()]),
    ),
  };
}

const DAYS_PATH = `flags.${MODULE_ID}.${TURN_DAYS_FLAG}`;

/** The bastion's module flags in a snapshot, without the days' record. */
function withoutDays(snapshot: Snapshot): Snapshot {
  const flags = Object.entries(snapshot.flags as Record<string, unknown>);
  return {
    ...snapshot,
    flags: Object.fromEntries(
      flags.filter(([key]) => key !== TURN_DAYS_FLAG),
    ) as Snapshot["flags"],
  };
}

async function writeEntry(
  character: ActorDocument,
  capture: Capture,
  isSettled: boolean,
  env: TurnLogEnv,
): Promise<void> {
  const bastion = findBastionActor(character, env.port);
  if (!bastion) return;
  const raw = (capture.before.flags as Record<string, unknown> | null)?.[
    TURN_DAYS_FLAG
  ];
  // The entry takes the days' record in: read as if it were gone, so the
  // undo record puts it back (docs/PLAN.md 13).
  const after = withoutDays(readSnapshot(character, bastion, env));
  const event =
    capture.events.at(-1) ?? rolledEarlier(character, capture.before, env);
  const summary = withDays(
    summarize(capture.before, after, {
      at: capture.at,
      days: capture.days,
      ...(event ? { event } : {}),
    }),
    readTurnDays(raw),
  );
  // An advance that counted no turn (it failed early) records nothing.
  if (summary.turn <= turnOf(capture.before)) return;
  await bastion.update({
    ...logUpdate(bastion, entryOf(capture, after, summary, isSettled)),
    ...(raw === undefined ? {} : { [DAYS_PATH]: deletion() }),
  });
}

/**
 * The event rolled earlier in the turn, at Maintain, from its card: the
 * GM's state says this turn's event was rolled, and the card carries
 * that turn (docs/PLAN.md 13, item 246).
 */
function rolledEarlier(
  character: ActorDocument,
  before: Snapshot,
  env: TurnLogEnv,
): EventKind | undefined {
  const gm = before.gm as { turn?: unknown; rolledFor?: unknown } | null;
  if (typeof gm?.turn !== "number" || gm.rolledFor !== gm.turn)
    return undefined;
  const card = env
    .messages()
    .findLast(
      (m) =>
        m.author?.isGM === true &&
        m.getFlag(MODULE_ID, "card") === "event" &&
        m.getFlag(MODULE_ID, "actorUuid") === character.uuid &&
        m.getFlag(MODULE_ID, "turn") === gm.turn,
    );
  const event = card?.getFlag(MODULE_ID, "event");
  return isEventKind(event) ? event : undefined;
}

const turnOf = (snapshot: Snapshot): number => {
  const gm = snapshot.gm as { turn?: unknown } | null;
  return typeof gm?.turn === "number" ? gm.turn : 0;
};

/** The entry: the summary with the undo record, or why there is none. */
function entryOf(
  capture: Capture,
  after: Snapshot,
  summary: ReturnType<typeof summarize>,
  isSettled: boolean,
): TurnLogEntry {
  if (!isSettled) return { ...summary, noUndo: "late" };
  const diff = diffSnapshots(capture.before, after, summary.turn);
  if (!("record" in diff)) return { ...summary, noUndo: diff.noUndo };
  // Stored only if it reads back: the undo would refuse it otherwise.
  return readUndo(plain(diff.record))
    ? { ...summary, undo: diff.record }
    : { ...summary, noUndo: "unreadable" };
}

/** Once the turn has settled: the entry. A failure is reported. */
export function endTurnLog(
  character: ActorDocument,
  env: TurnLogEnv,
): Promise<void> {
  const capture = open.get(character.uuid);
  if (!capture) return Promise.resolve();
  return closingWith(
    character.uuid,
    closeTurn(character, capture, env).finally(() => {
      open.delete(character.uuid);
    }),
  );
}

async function closeTurn(
  character: ActorDocument,
  capture: Capture,
  env: TurnLogEnv,
): Promise<void> {
  try {
    const isSettled = await settled(character, env);
    // Read in the queue: event cards may still have come in.
    await env.serial(character.uuid, () =>
      writeEntry(
        character,
        open.get(character.uuid) ?? capture,
        isSettled,
        env,
      ),
    );
  } catch (error: unknown) {
    env.onError(error);
  }
}
