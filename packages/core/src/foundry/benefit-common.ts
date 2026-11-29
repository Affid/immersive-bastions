import type { EffectTarget } from "./benefit-effects.ts";
import { cardData, type CircleDeps } from "./circle.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import type { GmStateStore } from "./gm-state.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * What the benefit requests share (docs/PLAN.md 8.6, M6 part 2), in the
 * GM's chunk: their deps, the room of a kind, the owner's presence, the
 * character a benefit goes to, and the room's card.
 */
export interface BenefitDeps extends CircleDeps {
  readonly gm: GmStateStore;
  /** A base weapon's name, for a Weapon Expert's effect. */
  readonly weaponName?: (key: string) => string;
}

export interface DrinkerDoc extends EffectTarget {
  readonly type?: string;
  readonly system?: {
    readonly attributes?: {
      readonly senses?: { readonly ranges?: { readonly darkvision?: unknown } };
    };
  };
}

export function roomOf(
  owned: Owned,
  id: string,
  subtype: string,
): FacilityItem | undefined {
  const room = owned.character.items.get(id);
  return isFacility(room) && room.system.type.subtype === subtype
    ? room
    : undefined;
}

export const absent = (
  owned: Owned,
  caller: Caller,
  deps: BenefitDeps,
): boolean => {
  if (caller.isGM) return false;
  const presence = presenceOf(owned.bastion, deps);
  return presence.away || presence.outOfCommission;
};

export function drinkerOf(
  uuid: string,
  deps: BenefitDeps,
): DrinkerDoc | undefined {
  const actor = deps.port.fromUuidSync(uuid) as DrinkerDoc | undefined;
  return actor?.type === "character" ? actor : undefined;
}

/** A card from the room to the owners and the GMs. */
export async function tell(
  character: ActorDocument,
  room: FacilityItem,
  line: string,
  deps: CircleDeps,
): Promise<void> {
  await deps.port.createChatMessage(
    cardData(character, room.name, [line], deps, "benefit"),
  );
}
