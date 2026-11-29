import { MODULE_ID } from "../constants.ts";
import { readTrainings, type Training } from "../domain/trainings.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import type { FoundryPort } from "./port.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import { chooseTrainees } from "./train-choose.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Training choices waiting for the owner (docs/PLAN.md 8.6, M6 part 2):
 * the Overview's list and the "Who trained?" button. A click loads the
 * dialogs from the `outcome-ask` chunk.
 */
export interface TrainDeps {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly onError: (error: unknown) => void;
  readonly canManage: (character: ActorDocument) => boolean;
  readonly isGM: () => boolean;
}

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

const B = `${MODULE_ID}.benefits`;

export function waitingTrainings(bastion: ActorDocument): readonly Training[] {
  return Object.values(readTrainings(flag(bastion, FLAG.trainings))).sort(
    (a, b) => a.turn - b.turn,
  );
}

export function trainButtonHtml(
  characterUuid: string,
  training: Training,
  l: Localize,
): string {
  return `<div class="ib-train-buttons"><button type="button" data-ib-train="${escapeHtml(training.id)}" data-ib-character="${escapeHtml(characterUuid)}">${escapeHtml(l(`${B}.train.choose`))}</button></div>`;
}

/** The Overview's section; the button for an owner or a GM. */
export function trainingPanelHtml(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: Pick<TrainDeps, "canManage" | "isGM">,
  l: Localize,
): string {
  const trainings = waitingTrainings(bastion);
  if (trainings.length === 0) return "";
  const answers = deps.isGM() || deps.canManage(character);
  const items = trainings.map((t) => {
    const trainer = l(`${MODULE_ID}.modes.trainer.${t.trainer}`);
    const text = escapeHtml(l(`${B}.panel.item`, { room: t.room, trainer }));
    return `<li>${text}${answers ? trainButtonHtml(character.uuid, t, l) : ""}</li>`;
  });
  return `<section class="ib-section"><h3>${escapeHtml(l(`${B}.panel.trainings`))}</h3><ul class="ib-list">${items.join("")}</ul></section>`;
}

/** Each "Who trained?" button loads the dialogs, then asks. */
export function wireTrainButtons(
  root: Pick<ParentNode, "querySelectorAll">,
  deps: TrainDeps & { readonly outcomeAsk?: () => Promise<OutcomeAsk> },
): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-ib-train]",
  )) {
    const { ibTrain, ibCharacter } = button.dataset;
    if (!ibTrain || !ibCharacter || !deps.outcomeAsk) continue;
    button.addEventListener("click", () => {
      chooseTrainees(ibCharacter, ibTrain, deps).catch(deps.onError);
    });
  }
}
