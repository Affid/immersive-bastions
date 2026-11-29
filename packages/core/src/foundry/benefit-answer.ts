import { MODULE_ID } from "../constants.ts";
import {
  readBenefitAnswer,
  type BenefitAnswer,
} from "../domain/benefit-answer.ts";
import { drinkBenefit } from "../domain/benefits.ts";
import { PUB } from "../domain/research.ts";
import { applyBenefit, type EffectTarget } from "./benefit-effects.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { drinksOf } from "./mode-read.ts";
import { presenceOf } from "./turn-engine.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * A request for a benefit (docs/PLAN.md 8.6, M6 part 2), on the active
 * GM's client, in the GM's chunk, in the character's queue. The caller
 * owns the room's character or is a GM (checked before); an owner must be
 * at the bastion. Each benefit is checked against the room, its mode and
 * the character it goes to, applied, and told on a card.
 */
export interface BenefitDeps extends CircleDeps {
  readonly gm: GmStateStore;
}

const T = `${MODULE_ID}.benefits`;

type Pour = Extract<BenefitAnswer, { action: "pour" }>;

interface DrinkerDoc extends EffectTarget {
  readonly type?: string;
  readonly system?: {
    readonly attributes?: {
      readonly senses?: { readonly ranges?: { readonly darkvision?: unknown } };
    };
  };
}

function roomOf(
  owned: Owned,
  id: string,
  subtype: string,
): FacilityItem | undefined {
  const room = owned.character.items.get(id);
  return isFacility(room) && room.system.type.subtype === subtype
    ? room
    : undefined;
}

const absent = (owned: Owned, caller: Caller, deps: BenefitDeps): boolean => {
  if (caller.isGM) return false;
  const presence = presenceOf(owned.bastion, deps);
  return presence.away || presence.outOfCommission;
};

function drinkerOf(uuid: string, deps: BenefitDeps): DrinkerDoc | undefined {
  const actor = deps.port.fromUuidSync(uuid) as DrinkerDoc | undefined;
  return actor?.type === "character" ? actor : undefined;
}

async function pour(
  owned: Owned,
  answer: Pour,
  caller: Caller,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const pub = roomOf(owned, answer.facilityId, PUB);
  if (!pub) return refused("missing");
  if (!drinksOf(pub)?.value.includes(answer.drink)) return refused("off-tap");
  if (absent(owned, caller, deps)) return refused("away");
  const drinker = drinkerOf(answer.targetUuid, deps);
  if (!drinker) return refused("missing");
  const range = drinker.system?.attributes?.senses?.ranges?.darkvision;
  const darkvision = typeof range === "number" ? range : 0;
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  await applyBenefit(
    drinker,
    drinkBenefit(answer.drink, { darkvision }),
    { facilityUuid: pub.uuid, bastionId: owned.bastion.id },
    l,
  );
  await tell(
    owned.character,
    pub,
    l(`${T}.card.poured`, {
      drinker: plainName(drinker.name),
      drink: l(`${MODULE_ID}.modes.drink.${answer.drink}`),
      room: plainName(pub.name),
    }),
    deps,
  );
  return { ok: true, value: "poured" };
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

export async function answerBenefit(
  owned: Owned,
  raw: unknown,
  caller: Caller,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const answer = readBenefitAnswer(raw);
  if (!answer) return refused("malformed");
  if (answer.action === "pour") return pour(owned, answer, caller, deps);
  return refused("malformed");
}
