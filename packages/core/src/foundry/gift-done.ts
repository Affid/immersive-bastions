import { MODULE_ID } from "../constants.ts";
import { giftFound, MAX_GIFTS, readGifts } from "../domain/gifts.ts";
import type { RoomChoice } from "../domain/room-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import type { OutcomeDeps } from "./research-done.ts";
import type { FacilityItem } from "./types.ts";

/**
 * The Observatory's finished Empower, Eldritch Discovery (docs/PLAN.md
 * 8.6, M6 part 3), on the active GM's client, in the GM's chunk: a d2; on
 * odd, a choice on the bastion for the owner to pick a charm and who gets
 * it, with a card. The choice never lapses.
 */
const T = `${MODULE_ID}.rests.gift.card`;

export async function giftDone(
  facility: FacilityItem,
  deps: OutcomeDeps,
): Promise<void> {
  const character = facility.parent;
  const bastion = character && findBastionActor(character, deps.port);
  if (!character || !bastion) return;
  const room = plainName(facility.name);
  const face = (await deps.port.roll("1d2")).total;
  const tell = (key: string, extra: Readonly<Record<string, string>> = {}) =>
    deps.port.createChatMessage(
      cardData(
        character,
        facility.name,
        [deps.port.localize(`${T}.${key}`, { room, roll: String(face) })],
        deps,
        "gift",
        extra,
      ),
    );
  if (!giftFound(face)) {
    await tell("nothing");
    return;
  }
  if (Object.keys(readGifts(flag(bastion, FLAG.gifts))).length >= MAX_GIFTS) {
    await tell("full");
    return;
  }
  const choice: RoomChoice = {
    id: deps.port.randomId(),
    facilityId: facility.id,
    room,
    turn: deps.turnOf(bastion),
  };
  await bastion.update({
    [`flags.${MODULE_ID}.${FLAG.gifts}.${choice.id}`]: choice,
  });
  await tell("found", { [FLAG.giftId]: choice.id });
}
