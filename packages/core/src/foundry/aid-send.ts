import { MODULE_ID } from "../constants.ts";
import { sentCount, type ChoiceAnswer } from "../domain/choice-answer.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import { aidDice, requestForAid } from "../domain/events.ts";
import {
  defenderSlots,
  pickVictims,
  specialFacilities,
  stockedArmory,
  type DefenderSlot,
} from "./defenders.ts";
import { deletion } from "./deletion.ts";
import { eventCardData } from "./event-card.ts";
import { choiceKey } from "./event-offers.ts";
import { FLAG, readGuests } from "./flags.ts";
import type { Owned } from "./gm-owned.ts";
import type { FoundryPort } from "./port.ts";
import { loadedActor } from "./types.ts";
import { buryAndRecord } from "./undead-return.ts";
import { goldText } from "./html.ts";

/**
 * Request for Aid (docs/PLAN.md 8.7): the defenders the owner ticked roll
 * a d6 each (d8s with a stocked Armory, then used up). 10 or more earns
 * 1d6 x 100 gp; less halves it and one of those sent dies. The reward
 * goes into the bastion's purse.
 */
type Send = Extract<ChoiceAnswer, { how: "send" }>;

const T = `${MODULE_ID}.events`;

/** The ticked slots as the bastion has them now; undefined if any changed. */
function sentSlots(owned: Owned, answer: Send, port: FoundryPort) {
  const slots = defenderSlots(specialFacilities(owned.character), port);
  const sent = answer.picks.map((pick) =>
    slots.find(
      (s) =>
        s.facility.id === pick.facilityId &&
        s.index === pick.index &&
        s.facility.system.defenders?.value[pick.index] === pick.actorUuid,
    ),
  );
  return sent.every((s) => s !== undefined) ? sent : undefined;
}

/**
 * One of those sent dies: a room's defender, or a guest mercenary. A
 * Necropolis's undead defender comes back later (undead-return.ts).
 */
async function killOne(
  owned: Owned,
  sent: readonly DefenderSlot[],
  mercenaries: number,
  port: FoundryPort,
): Promise<readonly string[]> {
  const { dead, mercenariesLost } = pickVictims(sent, mercenaries, 1, port);
  const [victim] = dead;
  if (victim) {
    const uuid = victim.facility.system.defenders?.value[victim.index] ?? "";
    const actor = loadedActor(port.fromUuidSync(uuid));
    const back = await buryAndRecord(dead, owned.bastion, port);
    const name = actor?.name ?? port.localize(`${T}.aid.defender`);
    return [port.localize(`${T}.aid.killed`, { name }), ...back];
  }
  if (mercenariesLost > 0) {
    const guests = readGuests(owned.bastion);
    await owned.bastion.setFlag(MODULE_ID, FLAG.guests, {
      ...guests,
      mercenaries: Math.max(0, guests.mercenaries - mercenariesLost),
    });
  }
  const name = port.localize(`${T}.aid.mercenary`);
  return [port.localize(`${T}.aid.killed`, { name })];
}

export async function sendAid(
  owned: Owned,
  choice: EventChoice,
  answer: Send,
  deps: { readonly port: FoundryPort },
): Promise<"sent" | "changed"> {
  const { character, bastion } = owned;
  const { port } = deps;
  const sent = sentSlots(owned, answer, port);
  // No more than the event found: a room's list is the owner's to edit.
  const counted = choice.defenders ?? Number.POSITIVE_INFINITY;
  if (
    !sent ||
    answer.mercenaries > readGuests(bastion).mercenaries ||
    sentCount(answer) > counted
  )
    return "changed";
  const armory = stockedArmory(specialFacilities(character));
  const { count, faces } = aidDice(sentCount(answer), armory !== undefined);
  const dice = `${String(count)}d${String(faces)}`;
  const rolls = (await port.roll(dice)).dice;
  const result = requestForAid(rolls, (await port.roll("1d6")).total);
  const gp = bastion.system.currency?.gp ?? 0;
  await bastion.update({
    [choiceKey(choice.id)]: deletion(),
    "system.currency.gp": gp + result.rewardGp,
  });
  const total = rolls.reduce((sum, r) => sum + r, 0);
  const gold = goldText(result.rewardGp);
  const lines = [
    port.localize(`${T}.aid.rolled`, {
      dice,
      rolls: rolls.join(", "),
      total: String(total),
    }),
    port.localize(`${T}.aid.${result.defenderKilled ? "halved" : "solved"}`, {
      gold,
    }),
  ];
  if (result.defenderKilled)
    lines.push(...(await killOne(owned, sent, answer.mercenaries, port)));
  if (armory) {
    await armory.update({ "system.trade.stock.stocked": false });
    lines.push(port.localize(`${T}.attack.armory`));
  }
  const title = port.localize(`${T}.names.request-for-aid`);
  await port.createChatMessage(
    eventCardData(character, title, lines, { [FLAG.card]: "event" }),
  );
  return "sent";
}
