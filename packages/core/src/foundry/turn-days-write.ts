import { MODULE_ID } from "../constants.ts";
import { addDay } from "../domain/turn-days.ts";
import type { Snapshot } from "../domain/turn-diff.ts";
import { readTurnDays, TURN_DAYS_FLAG } from "../domain/turn-log-read.ts";
import { summarize } from "../domain/turn-summary.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { HookBus } from "./completions.ts";
import { replacement } from "./deletion.ts";
import { flag } from "./flags.ts";
import { plain, readSnapshot } from "./turn-snapshot.ts";
import {
  closed,
  closingWith,
  recording,
  settled,
  SETTLE_MS,
  type TurnLogEnv,
} from "./turn-log-write.ts";
import { isFacility, itemsOf, type ActorDocument } from "./types.ts";

/**
 * A day's capture (docs/PLAN.md 7.1, 13), on the active GM's client: in
 * calendar mode dnd5e finishes orders at midnight, outside a turn's end.
 * A snapshot before the day's advance, another once dnd5e's batch has
 * landed and deliveries are done; what the day finished goes into the
 * bastion's days' record, which the turn's end takes in.
 */

/** dnd5e fires it once a time passage's batch is written. */
const BATCH_HOOK = "dnd5e.preCreateTimePassedMessage";

interface DayCapture {
  readonly before: Snapshot;
  /** dnd5e's batch, when the day's updates wait for it. */
  readonly batch?: Promise<void>;
}

/** Days being recorded, by character uuid. */
const days = new Map<string, DayCapture>();
/** Those waiting for dnd5e's next batch. */
let waiting: (() => void)[] = [];
let listening: HookBus | undefined;

function listen(hooks: HookBus): void {
  if (listening === hooks) return;
  listening = hooks;
  hooks.on(BATCH_HOOK, () => {
    const done = waiting;
    waiting = [];
    for (const resolve of done) resolve();
  });
}

const nextBatch = (): Promise<void> =>
  new Promise((resolve) => {
    waiting = [...waiting, resolve];
  });

/** Whether a character's day is being recorded. */
export function dayOpen(characterUuid: string): boolean {
  return days.has(characterUuid);
}

/** An order that could finish: a day without one does nothing. */
const underWay = (character: ActorDocument): boolean =>
  itemsOf(character).some(
    (item) => isFacility(item) && (item.system.progress.max ?? 0) > 0,
  );

/**
 * Before a day's advance (shorter than a turn): the snapshot to compare
 * with, for a character with an order under way. A day that starts while
 * the character's turn's end is recorded is left to that turn's end.
 */
export async function startDay(
  character: ActorDocument,
  deferred: boolean,
  env: TurnLogEnv,
): Promise<void> {
  await closed(character.uuid);
  const uuid = character.uuid;
  if (recording(uuid) || days.has(uuid) || !underWay(character)) return;
  const bastion = findBastionActor(character, env.port);
  if (!bastion) return;
  listen(env.hooks);
  days.set(uuid, {
    before: readSnapshot(character, bastion, env),
    ...(deferred ? { batch: nextBatch() } : {}),
  });
}

const DAYS_PATH = `flags.${MODULE_ID}.${TURN_DAYS_FLAG}`;

async function writeDay(
  character: ActorDocument,
  capture: DayCapture,
  env: TurnLogEnv,
): Promise<void> {
  const bastion = findBastionActor(character, env.port);
  if (!bastion) return;
  const after = readSnapshot(character, bastion, env);
  const { completed, delivered, gold } = summarize(capture.before, after, {
    at: 0,
    days: 0,
  });
  // Read with the log's limits: item names on a character are its owner's.
  const day = readTurnDays(plain({ completed, delivered, gold }));
  if (!day) return;
  const record = addDay(readTurnDays(flag(bastion, TURN_DAYS_FLAG)), day);
  await bastion.update({
    [DAYS_PATH]: replacement(plain(record) as object),
  });
}

async function closeDay(
  character: ActorDocument,
  capture: DayCapture,
  env: TurnLogEnv,
): Promise<void> {
  try {
    if (capture.batch) await Promise.race([capture.batch, env.wait(SETTLE_MS)]);
    await settled(character, env);
    await env.serial(character.uuid, () => writeDay(character, capture, env));
  } catch (error: unknown) {
    env.onError(error);
  }
}

/** After the day's advance: what it did, into the days' record. */
export function endDay(
  character: ActorDocument,
  env: TurnLogEnv,
): Promise<void> {
  const capture = days.get(character.uuid);
  if (!capture) return Promise.resolve();
  return closingWith(
    character.uuid,
    closeDay(character, capture, env).finally(() => {
      days.delete(character.uuid);
    }),
  );
}
