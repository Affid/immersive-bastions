import { MODULE_ID } from "../constants.ts";
import { readTrainings, trainingOf } from "../domain/trainings.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { BENEFIT_ACTION } from "./benefit-wiring.ts";
import { onPress } from "./busy.ts";
import { tellOutcome } from "./chat.ts";
import { flag, FLAG } from "./flags.ts";
import { partyOf } from "./party.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import { trainButtonHtml, type TrainDeps } from "./training-list.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Who trained at a Training Area (docs/PLAN.md 8.6, M6 part 2): the
 * choice's button on its card, and the answer sent to the GM's client.
 * The dialog loads from the `outcome-ask` chunk on first use.
 */
const B = `${MODULE_ID}.benefits`;

/** The dialog's chunk, loaded on first use. */
export type TrainChooseDeps = TrainDeps & {
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
};

/** Asks who trained for a waiting training, and tells the GM's client. */
export async function chooseTrainees(
  characterUuid: string,
  trainingId: string,
  deps: TrainChooseDeps,
): Promise<void> {
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const training = trainingOf(
    readTrainings(flag(bastion, FLAG.trainings)),
    trainingId,
  );
  if (!training) {
    deps.port.notify("warn", deps.port.localize(`${B}.train.gone`));
    return;
  }
  if (!deps.outcomeAsk) return;
  const ask = await deps.outcomeAsk();
  const trainees = await ask.askTrainees(
    {
      room: training.room,
      trainer: training.trainer,
      candidates: partyOf(deps.port),
      ticked: character.uuid,
    },
    deps.port,
  );
  if (!trainees) return;
  const answer = await deps.askGm(BENEFIT_ACTION, {
    characterUuid: character.uuid,
    action: "train",
    choiceId: training.id,
    trainees,
  });
  tellOutcome(answer, `${B}.outcome`, deps.port);
}

/** A training card's button, for an owner or a GM, while it waits. */
export function trainingCardButtons(
  container: Element | null,
  message: { getFlag(scope: string, key: string): unknown },
  character: ActorDocument | undefined,
  deps: TrainChooseDeps,
): void {
  if (!container || !character) return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const id = message.getFlag(MODULE_ID, FLAG.trainingId);
  const bastion = findBastionActor(character, deps.port);
  if (typeof id !== "string" || !bastion) return;
  const training = trainingOf(readTrainings(flag(bastion, FLAG.trainings)), id);
  if (!training) return;
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    deps.port.localize(key, data);
  container.insertAdjacentHTML(
    "beforeend",
    trainButtonHtml(character.uuid, training, l),
  );
  for (const button of container.querySelectorAll<HTMLButtonElement>(
    "[data-ib-train]",
  ))
    onPress(
      button,
      () => chooseTrainees(character.uuid, training.id, deps),
      deps.onError,
    );
}
