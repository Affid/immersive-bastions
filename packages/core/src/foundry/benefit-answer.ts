import { MODULE_ID } from "../constants.ts";
import {
  readBenefitAnswer,
  type BenefitAnswer,
} from "../domain/benefit-answer.ts";
import {
  drinkBenefit,
  trainingBenefit,
  type TrainingPick,
} from "../domain/benefits.ts";
import type { Trainer } from "../domain/modes.ts";
import { readTrainings, trainingOf } from "../domain/trainings.ts";
import { isWeapon, weaponCategory } from "../domain/weapons.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import { PUB } from "../domain/research.ts";
import { applyBenefit, type EffectTarget } from "./benefit-effects.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import type { GmStateStore } from "./gm-state.ts";
import { drinksOf, TRAINING_AREA } from "./mode-read.ts";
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
  /** A base weapon's name, for a Weapon Expert's effect. */
  readonly weaponName?: (key: string) => string;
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

type Train = Extract<BenefitAnswer, { action: "train" }>;

interface Picked {
  readonly actor: DrinkerDoc;
  readonly pick: TrainingPick;
}

const isAnswer = (value: readonly Picked[] | GmAnswer): value is GmAnswer =>
  "ok" in value;

/** Each trainee checked: a character, with the pick the trainer needs. */
function traineesOf(
  answer: Train,
  trainer: Trainer,
  deps: BenefitDeps,
): readonly Picked[] | GmAnswer {
  const picked: Picked[] = [];
  for (const trainee of answer.trainees) {
    const actor = drinkerOf(trainee.uuid, deps);
    if (!actor) return refused("missing");
    if (trainer === "skills" && !trainee.skill) return refused("malformed");
    if (trainer === "weapon" && !isWeapon(trainee.weapon))
      return refused("malformed");
    const pick: TrainingPick =
      trainer === "skills"
        ? { ...(trainee.skill ? { skill: trainee.skill } : {}) }
        : trainer === "weapon" && trainee.weapon
          ? { weapon: trainee.weapon }
          : {};
    picked.push({ actor, pick });
  }
  return picked;
}

function proficientWith(
  actor: DrinkerDoc,
  weapon: string | undefined,
): boolean {
  if (!weapon) return false;
  const value = (
    actor.system as { traits?: { weaponProf?: { value?: unknown } } }
  ).traits?.weaponProf?.value;
  const profs =
    value instanceof Set ? value : new Set(Array.isArray(value) ? value : []);
  return profs.has(weapon) || profs.has(weaponCategory(weapon));
}

async function train(
  owned: Owned,
  answer: Train,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const trainings = readTrainings(flag(owned.bastion, FLAG.trainings));
  const training = trainingOf(trainings, answer.choiceId);
  const room = training && roomOf(owned, training.facilityId, TRAINING_AREA);
  if (!training || !room) return refused("missing");
  const picked = traineesOf(answer, training.trainer, deps);
  if (isAnswer(picked)) return picked;
  // Ended first, so a repeated answer finds it gone.
  await owned.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.trainings}.${training.id}`]: deletion(),
  });
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  const source = { facilityUuid: room.uuid, bastionId: owned.bastion.id };
  for (const { actor, pick } of picked) {
    const benefit = trainingBenefit(
      training.trainer,
      pick,
      proficientWith(actor, pick.weapon),
    );
    const detail = pick.skill
      ? l(`${T}.skill.${pick.skill}`)
      : pick.weapon
        ? (deps.weaponName?.(pick.weapon) ?? pick.weapon)
        : undefined;
    await applyBenefit(actor, benefit, source, l, detail);
  }
  await tell(
    owned.character,
    room,
    l(`${T}.card.trained`, {
      names: picked.map((p) => plainName(p.actor.name)).join(", "),
      room: plainName(room.name),
      trainer: l(`${MODULE_ID}.modes.trainer.${training.trainer}`),
    }),
    deps,
  );
  return { ok: true, value: "trained" };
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
  if (answer.action === "train") return train(owned, answer, deps);
  return refused("malformed");
}
