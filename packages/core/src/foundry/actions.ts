import type { EventKind } from "../domain/events.ts";
import type { Presence } from "../domain/turn-mode.ts";
import { rollBastionEvent } from "./bastion-events.ts";
import {
  maintain,
  setPresence,
  type MaintainOutcome,
  type TurnDeps,
} from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/** What macros and other modules can ask of the module. */
export interface BastionActions {
  /** The character issues Maintain for this turn. */
  maintain(characterUuid: string): Promise<MaintainOutcome | "no-character">;
  setPresence(characterUuid: string, presence: Presence): Promise<boolean>;
  /** GM only: rolls the character's Bastion Events now. */
  rollEvent(characterUuid: string): Promise<EventKind | undefined>;
}

export interface ActionDeps extends TurnDeps {
  readonly isGM: () => boolean;
}

function characterFrom(
  uuid: string,
  deps: ActionDeps,
): ActorDocument | undefined {
  const found = deps.port.fromUuidSync(uuid) as { type?: unknown } | undefined;
  return found?.type === "character" ? (found as ActorDocument) : undefined;
}

export function createActions(deps: () => ActionDeps): BastionActions {
  return Object.freeze({
    maintain: async (uuid: string) => {
      const character = characterFrom(uuid, deps());
      return character ? maintain(character, deps()) : "no-character";
    },
    setPresence: async (uuid: string, presence: Presence) => {
      const character = characterFrom(uuid, deps());
      return character ? setPresence(character, presence, deps().port) : false;
    },
    rollEvent: async (uuid: string) => {
      const d = deps();
      const character = characterFrom(uuid, d);
      if (!character || !d.isGM()) return undefined;
      return rollBastionEvent(character, {
        port: d.port,
        settings: d.settings,
      });
    },
  });
}
