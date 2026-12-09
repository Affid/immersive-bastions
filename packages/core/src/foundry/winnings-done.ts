import { MODULE_ID } from "../constants.ts";
import { isFreeTrade, winningsFormula } from "../domain/gaming-hall.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { addGold } from "./delivery.ts";
import { orderRecordOf } from "./room-store.ts";
import type { ActorDocument, FacilityItem } from "./types.ts";
import { goldText } from "./html.ts";

/**
 * A Gaming Hall's finished trade (docs/PLAN.md 8.6), on the active GM's
 * client, in the GM's chunk: a d100 picks how many d6 the house wins,
 * times ten in gold, which goes into the bastion's purse with a card to
 * the owners and the GMs.
 */
const T = `${MODULE_ID}.research`;

/** The d100, then the band's dice; the gold goes into the purse. */
async function win(
  bastion: ActorDocument,
  room: string,
  deps: CircleDeps,
): Promise<string> {
  const d100 = (await deps.port.roll("1d100")).total;
  const formula = winningsFormula(d100);
  const gold = (await deps.port.roll(formula)).total;
  await addGold(bastion, gold);
  return deps.port.localize(`${T}.card.winnings`, {
    room,
    roll: String(d100),
    formula,
    gold: goldText(gold),
  });
}

export async function winningsDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const bastion = findBastionActor(character, deps.port);
  const room = plainName(facility.name);
  const line =
    bastion && isFreeTrade(orderRecordOf(bastion, facility.id))
      ? await win(bastion, room, deps)
      : deps.port.localize(`${T}.card.winningsUnrecorded`, { room });
  await deps.port.createChatMessage(
    cardData(character, facility.name, [line], deps, "winnings"),
  );
}
