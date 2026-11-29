import type { EventKind } from "../domain/events.ts";
import type { EventDeps } from "./bastion-events.ts";
import type { GmStateStore } from "./gm-state.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ActorDocument } from "./types.ts";
import { visitsAttacked, type VisitWatchDeps } from "./visit-watch.ts";

/**
 * Bastion Events run from the GM's chunk (docs/PLAN.md 8.7, 8.9): the
 * entry only hands them what they need, so their code stays out of it.
 */
export interface EventWiring extends VisitWatchDeps {
  readonly gmState: GmStateStore;
}

export function eventDeps(
  env: EventWiring,
  settings: () => ModuleSettings,
): EventDeps {
  return {
    port: env.port,
    settings,
    walled: (bastion) => env.gmState.get(bastion.id).walled,
    onAttack: visitsAttacked(env),
    onError: env.onError,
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
