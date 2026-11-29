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
 * The Observatory's charm on its card (docs/PLAN.md 8.6, M6 part 3): a
 * "Pick a charm" button for an owner or a GM while the choice waits; the
 * dialog loads from the `outcome-ask` chunk, and the pick goes to the
 * GM's client.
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

function waitingGift(character: ActorDocument, id: unknown, port: FoundryPort) {
  const bastion = findBastionActor(character, port);
  if (!bastion || typeof id !== "string") return undefined;
  return choiceOf(
    readRoomChoices(flag(bastion, FLAG.gifts), MAX_ROOM_CHOICES),
    id,
  );
}

/** Asks which charm and who, and tells the GM's client. */
export async function chooseGift(
  characterUuid: string,
  choiceId: string,
  deps: RestChooseDeps,
): Promise<void> {
  const character = deps.port.fromUuidSync(characterUuid) as
    ActorDocument | undefined;
  if (character?.type !== "character") return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const gift = waitingGift(character, choiceId, deps.port);
  if (!gift) {
    deps.port.notify("warn", deps.port.localize(`${T}.choice.gone`));
    return;
  }
  if (!deps.outcomeAsk) return;
  const ask = await deps.outcomeAsk();
  const picked = await ask.askGift(
    {
      room: gift.room,
      candidates: giftCandidates(character, deps),
      ticked: character.uuid,
    },
    deps.port,
  );
  if (!picked) return;
  const answer = await deps.askGm(REST_ACTION, {
    characterUuid: character.uuid,
    action: "gift",
    choiceId: gift.id,
    charm: picked.charm,
    targetUuid: picked.targetUuid,
  });
  tellOutcome(answer, `${T}.outcome`, deps.port);
}

/** The card's button, for an owner or a GM, while its choice waits. */
export function restChoiceButtons(
  container: Element | null,
  message: { getFlag(scope: string, key: string): unknown },
  character: ActorDocument | undefined,
  deps: RestChooseDeps,
): void {
  if (!container || !character) return;
  if (!deps.isGM() && !deps.canManage(character)) return;
  const gift = waitingGift(
    character,
    message.getFlag(MODULE_ID, FLAG.giftId),
    deps.port,
  );
  if (!gift) return;
  const label = escapeHtml(deps.port.localize(`${T}.gift.pick`));
  container.insertAdjacentHTML(
    "beforeend",
    `<div class="card-buttons immersive-bastions-buttons"><button type="button" data-ib-rest-choice><i class="fa-solid fa-star" inert></i> <span>${label}</span></button></div>`,
  );
  for (const button of container.querySelectorAll("[data-ib-rest-choice]"))
    button.addEventListener("click", () => {
      chooseGift(character.uuid, gift.id, deps).catch(deps.onError);
    });
}
