import { MODULE_ID } from "../constants.ts";
import { dueTrainings, readTrainings } from "../domain/trainings.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, type CircleDeps } from "./circle.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * At a turn's end, in the character's queue (docs/PLAN.md 8.6, M6 part
 * 2): training choices made in an earlier turn lapse, and nobody gets
 * the benefit, as event choices lapse (decision 98).
 */
export interface TrainingCloseDeps extends CircleDeps {
  readonly turnOf: (bastion: ActorDocument) => number;
}

export async function closeDueTrainings(
  character: ActorDocument,
  deps: TrainingCloseDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const due = dueTrainings(
    readTrainings(flag(bastion, FLAG.trainings)),
    deps.turnOf(bastion),
  );
  if (due.length === 0) return;
  await bastion.update(
    Object.fromEntries(
      due.map((t) => [
        `flags.${MODULE_ID}.${FLAG.trainings}.${t.id}`,
        deletion(),
      ]),
    ),
  );
  const lines = due.map((t) =>
    deps.port.localize(`${MODULE_ID}.benefits.card.trainingLapsed`, {
      room: t.room,
    }),
  );
  await deps.port.createChatMessage(
    cardData(character, character.name, lines, deps, "training"),
  );
}
