import type { EventKind } from "../domain/events.ts";
import { absentRefusal } from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tellOutcome } from "./chat.ts";
import type { ChoiceDeps, EventAsk } from "./choice-buttons.ts";
import { readEventChoices } from "./event-choices-read.ts";
import type { CloseDeps } from "./event-close.ts";
import type { RunHold } from "./event-held.ts";
import type { GmAction } from "./gm-handlers.ts";
import { ownedBy, type OwnedDeps } from "./gm-owned.ts";
import type { SettleDeps } from "./gm-settle.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { LazyUse } from "./lazy-load.ts";
import type { FoundryPort } from "./port.ts";
import type { Serializer } from "./serial.ts";
import type { ModuleSettings } from "./settings.ts";
import { presenceOf } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";
import { visitsAttacked, type VisitWatchDeps } from "./visit-watch.ts";

/**
 * Bastion Events run from the GM's chunk (docs/PLAN.md 8.7, 8.9): the
 * entry only hands them what they need, so their code stays out of it.
 */
export interface EventWiring extends VisitWatchDeps {
  readonly gmState: GmStateStore;
  /** The GM users, for the cards of events held for them. */
  readonly gmIds: () => readonly string[];
  /** A run playing on this client takes the events held (PLAN.md 13, item 303). */
  readonly runHold?: RunHold;
}

type Attacked = (
  character: ActorDocument,
  bastion: ActorDocument,
  turn?: number,
) => Promise<void>;

/** After an attack's card: visiting casters and the rooms' visitors leave. */
function attacked(env: EventWiring): Attacked {
  const visits = visitsAttacked(env);
  return async (character, bastion, turn) => {
    await visits(character, bastion);
    await env
      .services()
      .then((gm) => gm.visitorsAttacked(character, bastion, turn))
      .catch(env.onError);
  };
}

export function eventDeps(
  env: EventWiring,
  settings: () => ModuleSettings,
): CloseDeps {
  return {
    port: env.port,
    settings,
    walled: (bastion) => env.gmState.get(bastion.id).walled,
    onAttack: attacked(env),
    onError: env.onError,
    turnOf: (bastion) => env.gmState.get(bastion.id).turn,
    gmIds: env.gmIds,
    ...(env.runHold ? { runHold: env.runHold } : {}),
  };
}

/** Rolls the character's Bastion Event on the GM's client. */
export function eventRoller(
  env: EventWiring,
  settings: () => ModuleSettings,
): (character: ActorDocument) => Promise<EventKind | undefined> {
  return async (character) =>
    (await env.services()).rollEvent(character, eventDeps(env, settings));
}

/**
 * At a turn's end, before its own event: the choices made in an earlier
 * turn lapse, in the character's queue (docs/PLAN.md 8.7).
 */
export function choiceCloser(
  env: EventWiring,
  settings: () => ModuleSettings,
  queue: Serializer,
): (character: ActorDocument) => Promise<void> {
  return (character) =>
    queue(character.uuid, async () => {
      const gm = await env.services();
      await gm.closeChoices(character, eventDeps(env, settings));
      // Training and Theater choices lapse at the same turn ends (M6).
      const closing = {
        port: env.port,
        recipients: env.recipients,
        turnOf: (bastion: ActorDocument) => env.gmState.get(bastion.id).turn,
      };
      await gm.closeTrainings(character, closing);
      await gm.closeTheater(character, closing);
    });
}

/** The request that answers an open event choice. */
export const EVENT_ANSWER_ACTION = "eventAnswer";

/**
 * Answering an event choice, on the active GM's client: who asks is
 * checked here; the GM's chunk does the rest in the character's queue.
 */
export function eventAnswerAction(
  env: EventWiring & OwnedDeps,
  settings: () => ModuleSettings,
): GmAction {
  return (raw, caller) => {
    const owned = ownedBy(
      (raw as { characterUuid?: unknown } | null)?.characterUuid,
      caller,
      env,
    );
    if (!("character" in owned)) return owned;
    return {
      key: owned.character.uuid,
      run: async () =>
        (await env.services()).answerChoice(owned, raw, caller, {
          ...eventDeps(env, settings),
          presence: (bastion) => presenceOf(bastion, { gm: env.gmState }),
        }),
    };
  };
}

/**
 * What paying changes for an event's entry: an owner who can't answer
 * can't pay it either, and a settled entry ends its choice.
 */
export function settleHooks(
  env: EventWiring,
  settings: () => ModuleSettings,
): Pick<SettleDeps, "payRefusal" | "afterSettle"> {
  return {
    payRefusal: (character, entryId) => {
      const bastion = findBastionActor(character, env.port);
      if (!bastion) return undefined;
      const named = Object.values(readEventChoices(bastion)).some(
        (c) => c.ledgerId === entryId,
      );
      return named
        ? absentRefusal(presenceOf(bastion, { gm: env.gmState }))
        : undefined;
    },
    afterSettle: async (character, entryId) =>
      (await env.services()).eventSettled(
        character,
        entryId,
        eventDeps(env, settings),
      ),
  };
}

/** Who answers event choices on this client, and how. */
export interface ChoiceEnv {
  readonly port: FoundryPort;
  readonly isGM: () => boolean;
  readonly isOwner: (character: ActorDocument) => boolean;
  readonly askGm: ChoiceDeps["askGm"];
  readonly onError: (error: unknown) => void;
}

export function choiceDeps(
  env: ChoiceEnv,
  eventAsk?: LazyUse<EventAsk>,
): ChoiceDeps {
  return {
    port: env.port,
    isGM: env.isGM,
    canManage: (character) => env.isGM() || env.isOwner(character),
    askGm: env.askGm,
    tell: (answer, key) => tellOutcome(answer, key, env.port),
    onError: env.onError,
    ...(eventAsk ? { eventAsk } : {}),
  };
}
