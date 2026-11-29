import { MODULE_ID } from "../constants.ts";
import {
  MAX_TRAININGS,
  readTrainings,
  type Training,
} from "../domain/trainings.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import type { OutcomeDeps } from "./research-done.ts";
import { orderRecordOf } from "./room-store.ts";
import type { FacilityItem } from "./types.ts";

/**
 * A Training Area's finished Empower (docs/PLAN.md 8.6, M6 part 2), on
 * the active GM's client, in the GM's chunk: a choice for the owner to
 * say who trained, with the trainer recorded with the order, and a card.
 * Without a recorded trainer nobody trained.
 */
const T = `${MODULE_ID}.benefits.card`;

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
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(`${T}.${key}`, data);
  const tell = (line: string, extra: Readonly<Record<string, string>> = {}) =>
    deps.port.createChatMessage(
      cardData(character, facility.name, [line], deps, "training", extra),
    );
  if (!trainer) {
    await tell(l("noTrainer", { room }));
    return;
  }
  const waiting = readTrainings(flag(bastion, FLAG.trainings));
  if (Object.keys(waiting).length >= MAX_TRAININGS) {
    await tell(l("trainingsFull", { room }));
    return;
  }
  const training: Training = {
    id: deps.port.randomId(),
    facilityId: facility.id,
    room,
    trainer,
    turn: deps.turnOf(bastion),
  };
  await bastion.update({
    [`flags.${MODULE_ID}.${FLAG.trainings}.${training.id}`]: training,
  });
  const name = deps.port.localize(`${MODULE_ID}.modes.trainer.${trainer}`);
  await tell(l("trainingDone", { room, trainer: name }), {
    trainingId: training.id,
  });
}
