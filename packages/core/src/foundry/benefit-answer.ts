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
import {
  afterPour,
  drinkSlots,
  pourFits,
  readPoured,
  type Drink,
} from "../domain/modes.ts";
import { HARPER_HIDEOUT } from "../domain/faerun-rooms.ts";
import { HARPER, skillsFor } from "../domain/skills.ts";
import { readTrainings, trainingOf, type Coach } from "../domain/trainings.ts";
import { isWeapon, weaponCategory } from "../domain/weapons.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import { PUB } from "../domain/research.ts";
import { applyBenefit } from "./benefit-effects.ts";
import {
  absent,
  drinkerOf,
  roomOf,
  tell,
  type BenefitDeps,
  type DrinkerDoc,
} from "./benefit-common.ts";
import { startMeditation, stopMeditation } from "./meditation.ts";
import { startStudy, stopStudy } from "./museum-study.ts";
import { plainName } from "./circle.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { drinksOf, TRAINING_AREA } from "./mode-read.ts";
import type { FacilityItem } from "./types.ts";

/**
 * A request for a benefit (docs/PLAN.md 8.6, M6 part 2), on the active
 * GM's client, in the GM's chunk, in the character's queue. The caller
 * owns the room's character or is a GM (checked before); an owner must be
 * at the bastion. Each benefit is checked against the room, its mode and
 * the character it goes to, applied, and told on a card.
 */
const T = `${MODULE_ID}.benefits`;

type Pour = Extract<BenefitAnswer, { action: "pour" }>;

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
  const drinker = drinkerOf(answer.targetUuid, caller, deps);
  if (!drinker) return refused("missing");
  if (!(await notePour(owned, pub, answer.drink, deps)))
    return refused("off-tap");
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

/**
 * The GM's own record of the different drinks a Pub poured this turn:
 * no more than it has on tap, whatever the owner wrote on the room.
 * False when this drink would be one too many.
 */
async function notePour(
  owned: Owned,
  pub: FacilityItem,
  drink: Drink,
  deps: BenefitDeps,
): Promise<boolean> {
  const turn = deps.gm.get(owned.bastion.id).turn;
  const all = flag(owned.bastion, FLAG.poured);
  const raw =
    typeof all === "object" && all !== null && Object.hasOwn(all, pub.id)
      ? (all as Record<string, unknown>)[pub.id]
      : undefined;
  const poured = readPoured(raw);
  if (!pourFits(poured, turn, drink, drinkSlots(pub.system.size ?? "")))
    return false;
  await owned.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.poured}.${pub.id}`]: afterPour(
      poured,
      turn,
      drink,
    ),
  });
  return true;
}

type Train = Extract<BenefitAnswer, { action: "train" }>;

interface Picked {
  readonly actor: DrinkerDoc;
  readonly pick: TrainingPick;
}

const isAnswer = (value: readonly Picked[] | GmAnswer): value is GmAnswer =>
  "ok" in value;

/** The pick the trainer needs: one of its skills, a weapon, or nothing. */
function pickFor(
  trainer: Coach,
  trainee: Train["trainees"][number],
): TrainingPick | undefined {
  const skills = skillsFor(trainer);
  if (skills.length > 0)
    return trainee.skill && skills.includes(trainee.skill)
      ? { skill: trainee.skill }
      : undefined;
  if (trainer !== "weapon") return {};
  return trainee.weapon && isWeapon(trainee.weapon)
    ? { weapon: trainee.weapon }
    : undefined;
}

/** Each trainee checked: a character, with the pick the trainer needs. */
function traineesOf(
  answer: Train,
  trainer: Coach,
  caller: Caller,
  deps: BenefitDeps,
): readonly Picked[] | GmAnswer {
  const picked: Picked[] = [];
  for (const trainee of answer.trainees) {
    const actor = drinkerOf(trainee.uuid, caller, deps);
    if (!actor) return refused("missing");
    const pick = pickFor(trainer, trainee);
    if (!pick) return refused("malformed");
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

/**
 * Each trainee's effect; on a character the caller doesn't own, a live
 * training benefit stays (only its owners or a GM replace it).
 */
async function applyTrainings(
  picked: readonly Picked[],
  trainer: Coach,
  room: FacilityItem,
  owned: Owned,
  caller: Caller,
  deps: BenefitDeps,
): Promise<{ readonly trained: string[]; readonly kept: string[] }> {
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  const source = { facilityUuid: room.uuid, bastionId: owned.bastion.id };
  const trained: string[] = [];
  const kept: string[] = [];
  for (const { actor, pick } of picked) {
    const benefit = trainingBenefit(
      trainer,
      pick,
      proficientWith(actor, pick.weapon),
    );
    const detail = pick.skill
      ? l(`${T}.skill.${pick.skill}`)
      : pick.weapon
        ? (deps.weaponName?.(pick.weapon) ?? pick.weapon)
        : undefined;
    const keepLive =
      !caller.isGM && deps.userOwns?.(caller.id, actor as never) !== true;
    const applied = await applyBenefit(actor, benefit, source, l, {
      ...(detail ? { detail } : {}),
      keepLive,
    });
    (applied ? trained : kept).push(plainName(actor.name));
  }
  return { trained, kept };
}

async function train(
  owned: Owned,
  answer: Train,
  caller: Caller,
  deps: BenefitDeps,
): Promise<GmAnswer> {
  const trainings = readTrainings(flag(owned.bastion, FLAG.trainings));
  const training = trainingOf(trainings, answer.choiceId);
  const kind = training?.trainer === HARPER ? HARPER_HIDEOUT : TRAINING_AREA;
  const room = training && roomOf(owned, training.facilityId, kind);
  if (!training || !room) return refused("missing");
  const picked = traineesOf(answer, training.trainer, caller, deps);
  if (isAnswer(picked)) return picked;
  // Ended first, so a repeated answer finds it gone.
  await owned.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.trainings}.${training.id}`]: deletion(),
  });
  const { trained, kept } = await applyTrainings(
    picked,
    training.trainer,
    room,
    owned,
    caller,
    deps,
  );
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  const trainer = l(`${MODULE_ID}.modes.trainer.${training.trainer}`);
  const lines = [
    ...(trained.length > 0
      ? [
          l(`${T}.card.trained`, {
            names: trained.join(", "),
            room: plainName(room.name),
            trainer,
          }),
        ]
      : []),
    ...(kept.length > 0
      ? [l(`${T}.card.kept`, { names: kept.join(", ") })]
      : []),
  ];
  await tell(owned.character, room, lines.join(" "), deps);
  return { ok: true, value: "trained" };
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
  if (answer.action === "train") return train(owned, answer, caller, deps);
  if (answer.action === "meditate")
    return startMeditation(owned, answer.facilityId, caller, deps);
  if (answer.action === "study")
    return startStudy(owned, answer.facilityId, answer.origin, caller, deps);
  if (answer.action === "endStudy")
    return stopStudy(owned, answer.facilityId, deps);
  return stopMeditation(owned, answer.facilityId, deps);
}
