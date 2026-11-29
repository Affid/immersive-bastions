import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import { deletion } from "./deletion.ts";
import { eventCardData } from "./event-card.ts";
import { writeChoice, type OfferDeps } from "./event-offers.ts";
import { FLAG } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Meditation Chamber's Inner Peace (docs/PLAN.md 8.6, 8.7): after an
 * Empower order there, the next event is rolled twice and the owner picks
 * one. The charge is a flag on the bastion actor, used by that roll.
 */
const CHARGE = `flags.${MODULE_ID}.${FLAG.innerPeace}`;
const T = `${MODULE_ID}.events.peace`;

export function hasInnerPeace(bastion: ActorDocument): boolean {
  return bastion.getFlag(MODULE_ID, FLAG.innerPeace) === true;
}

export async function usePeace(bastion: ActorDocument): Promise<void> {
  await bastion.update({ [CHARGE]: deletion() });
}

/**
 * Uses the charge on two different events: the choice and its card.
 * False when the bastion can't take another choice (the charge is kept).
 */
export async function offerPeace(
  character: ActorDocument,
  bastion: ActorDocument,
  events: readonly [EventKind, EventKind],
  deps: OfferDeps,
): Promise<boolean> {
  const choiceId = await writeChoice(
    bastion,
    "peace",
    deps,
    { events },
    { [CHARGE]: deletion() },
  );
  if (!choiceId) return false;
  const [first, second] = events.map((kind) =>
    deps.port.localize(`${MODULE_ID}.events.names.${kind}`),
  );
  const line = deps.port.localize(`${T}.offer`, {
    first: first ?? "",
    second: second ?? "",
  });
  await deps.port.createChatMessage(
    eventCardData(character, deps.port.localize(`${T}.title`), [line], {
      [FLAG.card]: "event",
      [FLAG.choiceId]: choiceId,
    }),
  );
  return true;
}
