import { MODULE_ID } from "../constants.ts";
import { winningsFormula } from "../domain/gaming-hall.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { cardData, plainName, type CircleDeps } from "./circle.ts";
import { addGold } from "./delivery.ts";
import type { FacilityItem } from "./types.ts";

/**
 * A Gaming Hall's finished trade (docs/PLAN.md 8.6), on the active GM's
 * client, in the GM's chunk: a d100 picks how many d6 the house wins,
 * times ten in gold, which goes into the bastion's purse with a card to
 * the owners and the GMs.
 */
const T = `${MODULE_ID}.research`;

export async function winningsDone(
  facility: FacilityItem,
  deps: CircleDeps,
): Promise<void> {
  const character = facility.parent;
  if (!character) return;
  const d100 = (await deps.port.roll("1d100")).total;
  const formula = winningsFormula(d100);
  const gold = (await deps.port.roll(formula)).total;
  const bastion = findBastionActor(character, deps.port);
  if (bastion) await addGold(bastion, gold);
  const line = deps.port.localize(
    `${T}.card.${bastion ? "winnings" : "winningsNoPurse"}`,
    {
      room: plainName(facility.name),
      roll: String(d100),
      formula,
      gold: String(gold),
    },
  );
  await deps.port.createChatMessage(
    cardData(character, facility.name, [line], deps, "winnings"),
  );
}
