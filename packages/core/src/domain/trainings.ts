import { HARPER, isTrainingSkill, type TrainingSkill } from "./skills.ts";
import { readTrainer, type Trainer } from "./modes.ts";
import { cleanText } from "./research.ts";

/**
 * A Training Area's finished Empower (docs/PLAN.md 8.6, M6 part 2), or a
 * Harper Hideout's Harper (docs/PLAN-FAERUN-ROOMS.md 3.2): a choice on
 * the bastion actor, which only the GM's client writes, for the owner to
 * say who trained, and each trainee's skill or weapon. It lapses at the
 * end of the next bastion turn, as event choices do.
 */
export type Coach = Trainer | typeof HARPER;

export interface Training {
  readonly id: string;
  readonly facilityId: string;
  /** The room's name when it was made. */
  readonly room: string;
  /** The trainer recorded with the order, or the Harper. */
  readonly trainer: Coach;
  /** The GM's turn count when it was made. */
  readonly turn: number;
}

export type Trainings = Readonly<Record<string, Training>>;

export interface Trainee {
  readonly uuid: string;
  readonly skill?: TrainingSkill;
  readonly weapon?: string;
}

export interface TrainingAnswer {
  readonly characterUuid: string;
  readonly choiceId: string;
  readonly trainees: readonly Trainee[];
}

export const MAX_TRAININGS = 20;
/** More than any party; a longer list is a forged request. */
export const MAX_TRAINEES = 12;
const MAX_ROOM = 100;
const MAX_TURN = 1_000_000;
const ID = /^[A-Za-z0-9]{1,64}$/;
const ACTOR_UUID = /^Actor\.[A-Za-z0-9]{1,64}$/;
const WEAPON = /^[a-z]{1,30}$/;

type Raw = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

function readTraining(raw: unknown): Training | undefined {
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.facilityId))
    return undefined;
  const trainer = raw.trainer === HARPER ? HARPER : readTrainer(raw.trainer);
  const { turn, room } = raw;
  if (!trainer || typeof room !== "string" || room.length > MAX_ROOM * 4)
    return undefined;
  if (!Number.isSafeInteger(turn) || (turn as number) < 0) return undefined;
  if ((turn as number) > MAX_TURN) return undefined;
  return {
    id: raw.id,
    facilityId: raw.facilityId,
    room: cleanText(room, MAX_ROOM),
    trainer,
    turn: turn as number,
  };
}

export function readTrainings(raw: unknown): Trainings {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw)
    .slice(0, MAX_TRAININGS)
    .flatMap(([key, value]) => {
      const training = readTraining(value);
      return training?.id === key ? [[key, training] as const] : [];
    });
  return Object.freeze(Object.fromEntries(entries));
}

export function trainingOf(
  trainings: Trainings,
  id: string,
): Training | undefined {
  return Object.hasOwn(trainings, id) ? trainings[id] : undefined;
}

/** Choices made in an earlier turn, which lapse at this turn's end. */
export function dueTrainings(
  trainings: Trainings,
  turnNow: number,
): readonly Training[] {
  return Object.values(trainings).filter((t) => t.turn < turnNow);
}

function readTrainee(raw: unknown): Trainee | undefined {
  if (!isRecord(raw)) return undefined;
  const { uuid, skill, weapon } = raw;
  if (typeof uuid !== "string" || !ACTOR_UUID.test(uuid)) return undefined;
  if (skill !== undefined && !isTrainingSkill(skill)) return undefined;
  if (
    weapon !== undefined &&
    (typeof weapon !== "string" || !WEAPON.test(weapon))
  )
    return undefined;
  return {
    uuid,
    ...(skill === undefined ? {} : { skill }),
    ...(weapon === undefined ? {} : { weapon: weapon }),
  };
}

function readTrainees(raw: unknown): readonly Trainee[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_TRAINEES)
    return undefined;
  const trainees: Trainee[] = [];
  for (const value of raw as unknown[]) {
    const trainee = readTrainee(value);
    if (!trainee) return undefined;
    if (!trainees.some((t) => t.uuid === trainee.uuid)) trainees.push(trainee);
  }
  return trainees;
}

/** The owner's answer, as sent; undefined when it doesn't read. */
export function readTrainingAnswer(raw: unknown): TrainingAnswer | undefined {
  if (!isRecord(raw)) return undefined;
  const { characterUuid, choiceId } = raw;
  if (typeof characterUuid !== "string" || !ACTOR_UUID.test(characterUuid))
    return undefined;
  if (!isId(choiceId)) return undefined;
  const trainees = readTrainees(raw.trainees);
  return trainees ? { characterUuid, choiceId, trainees } : undefined;
}
