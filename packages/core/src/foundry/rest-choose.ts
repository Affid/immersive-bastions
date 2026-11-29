import { MODULE_ID } from "../constants.ts";
import {
  choiceOf,
  readRoomChoices,
  MAX_ROOM_CHOICES,
} from "../domain/room-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { tellOutcome } from "./chat.ts";
import { flag, FLAG } from "./flags.ts";
import type { GmAnswer } from "./gm-request.ts";
import { escapeHtml } from "./html.ts";
import { partyOf } from "./party.ts";
import type { FoundryPort } from "./port.ts";
import type { Choosable, OutcomeAsk } from "./research-ask.ts";
import { REST_ACTION } from "./rest-wiring.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Observatory's charm and the Theater's contributors on their cards
 * (docs/PLAN.md 8.6, M6 part 3): a button for an owner or a GM while the
 * choice waits; the dialog loads from the `outcome-ask` chunk, and the
 * answer goes to the GM's client.
 */
export interface RestChooseDeps {
  readonly port: FoundryPort;
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  readonly isGM: () => boolean;
  readonly canManage: (character: ActorDocument) => boolean;
  readonly onError: (error: unknown) => void;
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
}

const T = `${MODULE_ID}.rests`;

/** The party and the owner; any character for a GM. */
export function giftCandidates(
  character: ActorDocument,
  deps: Pick<RestChooseDeps, "port" | "isGM">,
): readonly Choosable[] {
  const pool = deps.isGM()
    ? deps.port
        .characters()
        .map((c) => ({ uuid: c.uuid, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : partyOf(deps.port);
  return pool.some((c) => c.uuid === character.uuid)
    ? pool
    : [...pool, { uuid: character.uuid, name: character.name }];
}

type ChoiceKind = "gift" | "theater";

const STORE: Readonly<Record<ChoiceKind, string>> = {
  gift: FLAG.gifts,
  theater: FLAG.theater,
};

function waiting(
  character: ActorDocument,
  kind: ChoiceKind,
  id: unknown,
  port: FoundryPort,
) {
  const bastion = findBastionActor(character, port);
  if (!bastion || typeof id !== "string") return undefined;
  return choiceOf(
    readRoomChoices(flag(bastion, STORE[kind]), MAX_ROOM_CHOICES),
    id,
  );
}

/** The dialog's answer as the request's payload; null when closed. */
async function ask(
  kind: ChoiceKind,
  question: { room: string; candidates: readonly Choosable[]; ticked: string },
  deps: RestChooseDeps,
): Promise<object | null> {
  if (!deps.outcomeAsk) return null;
  const dialogs = await deps.outcomeAsk();
  if (kind === "gift") {
    const pick = await dialogs.askGift(question, deps.port);
    return pick && { charm: pick.charm, targetUuid: pick.targetUuid };
  }
  const pick = await dialogs.askTheater(question, deps.port);
  return pick && { contributors: pick.contributors, successes: pick.successes };
}

/** Asks the owner's answer to a waiting choice, and tells the GM's client. */
export async function chooseRest(
  kind: ChoiceKind,
  characterUuid: string,
  choiceId: string,
  deps: RestChooseDeps,
): Promise<void> {
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const choice = waiting(character, kind, choiceId, deps.port);
  if (!choice) {
    deps.port.notify("warn", deps.port.localize(`${T}.choice.gone`));
    return;
  }
  const picked = await ask(
    kind,
    {
      room: choice.room,
      candidates: giftCandidates(character, deps),
      ticked: character.uuid,
    },
    deps,
  );
  if (!picked) return;
  const answer = await deps.askGm(REST_ACTION, {
    characterUuid: character.uuid,
    action: kind,
    choiceId: choice.id,
    ...picked,
  });
  tellOutcome(answer, `${T}.outcome`, deps.port);
}

/** Asks which charm and who, and tells the GM's client. */
export function chooseGift(
  characterUuid: string,
  choiceId: string,
  deps: RestChooseDeps,
): Promise<void> {
  return chooseRest("gift", characterUuid, choiceId, deps);
}

const BUTTONS: Readonly<Record<ChoiceKind, readonly [string, string]>> = {
  gift: ["gift.pick", "fa-star"],
  theater: ["theater.pick", "fa-masks-theater"],
};

/** The card's button, for an owner or a GM, while its choice waits. */
export function restChoiceButtons(
  container: Element | null,
  message: { getFlag(scope: string, key: string): unknown },
  character: ActorDocument | undefined,
  deps: RestChooseDeps,
): void {
  if (!container || !character) return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const giftId = message.getFlag(MODULE_ID, FLAG.giftId);
  const kind: ChoiceKind = giftId === undefined ? "theater" : "gift";
  const id =
    kind === "gift" ? giftId : message.getFlag(MODULE_ID, FLAG.theaterId);
  const choice = waiting(character, kind, id, deps.port);
  if (!choice) return;
  const [labelKey, icon] = BUTTONS[kind];
  const label = escapeHtml(deps.port.localize(`${T}.${labelKey}`));
  container.insertAdjacentHTML(
    "beforeend",
    `<div class="card-buttons immersive-bastions-buttons"><button type="button" data-ib-rest-choice><i class="fa-solid ${icon}" inert></i> <span>${label}</span></button></div>`,
  );
  for (const button of container.querySelectorAll("[data-ib-rest-choice]"))
    button.addEventListener("click", () => {
      chooseRest(kind, character.uuid, choice.id, deps).catch(deps.onError);
    });
}
