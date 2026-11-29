import { MODULE_ID } from "../constants.ts";
import type { CharmPicks } from "../domain/charm-items.ts";
import type { GiftAnswer } from "../domain/gifts.ts";
import { choiceOf } from "../domain/room-choices.ts";
import { readGifts } from "../domain/gifts.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { deletion } from "./deletion.ts";
import { flag, FLAG } from "./flags.ts";
import type { Caller } from "./gm-handlers.ts";
import type { Owned } from "./gm-owned.ts";
import { refused, type GmAnswer } from "./gm-request.ts";
import { giveCharm } from "./rest-items.ts";
import { isPlayerCharacter } from "./party.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The owner's pick for the Observatory's charm (docs/PLAN.md 8.6, M6 part
 * 3), on the active GM's client, in the GM's chunk, in the character's
 * queue: one of the three charms for the owner or a player character (a
 * GM: any character). The choice ends before the charm is given, so a
 * retried answer finds it gone rather than giving twice; a charm that
 * can't be given puts the choice back.
 */
export interface GiftDeps extends CircleDeps {
  readonly picks: CharmPicks;
}

const T = `${MODULE_ID}.rests.gift.card`;

/** The owner, a player character, or for a GM any character. */
function recipientOf(
  uuid: string,
  owned: Owned,
  caller: Caller,
  deps: GiftDeps,
): ActorDocument | undefined {
  if (uuid === owned.character.uuid) return owned.character;
  const actor = deps.port.fromUuidSync(uuid) as ActorDocument | undefined;
  if (actor?.type !== "character") return undefined;
  return caller.isGM || isPlayerCharacter(actor, deps.port) ? actor : undefined;
}

export async function answerGift(
  owned: Owned,
  answer: GiftAnswer,
  caller: Caller,
  deps: GiftDeps,
): Promise<GmAnswer> {
  const gifts = readGifts(flag(owned.bastion, FLAG.gifts));
  const choice = choiceOf(gifts, answer.choiceId);
  if (!choice) return refused("gone");
  const target = recipientOf(answer.targetUuid, owned, caller, deps);
  if (!target) return refused("missing");
  const key = `flags.${MODULE_ID}.${FLAG.gifts}.${choice.id}`;
  await owned.bastion.update({ [key]: deletion() });
  const item = await giveCharm(target, answer.charm, null, deps).catch(
    async (error: unknown) => {
      // Not given: the choice comes back for another try.
      await owned.bastion.update({ [key]: choice });
      throw error;
    },
  );
  const line = deps.port.localize(`${T}.given`, {
    name: plainName(target.name),
    charm: item?.name ?? answer.charm,
  });
  await deps.port.createChatMessage(
    cardData(owned.character, choice.room, [line], deps, "gift"),
  );
  return { ok: true, value: "given" };
}
