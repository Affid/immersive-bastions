import { MODULE_ID } from "../constants.ts";
import {
  MAX_TRAININGS,
  readTrainings,
  type Coach,
  type Training,
} from "../domain/trainings.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import type { OutcomeDeps } from "./research-done.ts";
import { orderRecordOf } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";

/**
 * A Training Area's finished Empower (docs/PLAN.md 8.6, M6 part 2), on
 * the active GM's client, in the GM's chunk: a choice for the owner to
 * say who trained, with the trainer recorded with the order, and a card.
 * Without a recorded trainer nobody trained. The Harper Hideout's Harper
 * leaves the same choice (`harper-done.ts`).
 */
const T = `${MODULE_ID}.benefits.card`;

export interface TrainingRoom {
  readonly character: ActorDocument;
  readonly bastion: ActorDocument;
  readonly facility: FacilityItem;
}

/**
 * Leaves a training choice on the bastion, told by `line` on a card that
 * carries its button; when too many wait, a card says it wasn't kept.
 */
export async function leaveTraining(
  at: TrainingRoom,
  trainer: Coach,
  line: string,
  deps: OutcomeDeps,
): Promise<void> {
  const room = plainName(at.facility.name);
  const tell = (text: string, extra: Readonly<Record<string, string>> = {}) =>
    deps.port.createChatMessage(
      cardData(at.character, at.facility.name, [text], deps, "training", extra),
    );
  const waiting = readTrainings(flag(at.bastion, FLAG.trainings));
  if (Object.keys(waiting).length >= MAX_TRAININGS) {
    await tell(deps.port.localize(`${T}.trainingsFull`, { room }));
    return;
  }
  const training: Training = {
    id: deps.port.randomId(),
    facilityId: at.facility.id,
    room,
    trainer,
    turn: deps.turnOf(at.bastion),
  };
  await at.bastion.update({
    [`flags.${MODULE_ID}.${FLAG.trainings}.${training.id}`]: training,
  });
  await tell(line, { trainingId: training.id });
}

export async function trainingDone(
  facility: FacilityItem,
  deps: OutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const record = orderRecordOf(bastion, facility.id);
  const trainer = record?.order === "empower" ? record.trainer : null;
  const room = plainName(facility.name);
  if (!trainer) {
    await deps.port.createChatMessage(
      cardData(
        character,
        facility.name,
        [deps.port.localize(`${T}.noTrainer`, { room })],
        deps,
        "training",
      ),
    );
    return;
  }
  const name = deps.port.localize(`${MODULE_ID}.modes.trainer.${trainer}`);
  await leaveTraining(
    { character, bastion, facility },
    trainer,
    deps.port.localize(`${T}.trainingDone`, { room, trainer: name }),
    deps,
  );
}
