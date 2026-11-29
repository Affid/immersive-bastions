import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { plainEventLines, type ApplyDeps } from "./event-apply.ts";
import { eventCardData } from "./event-card.ts";
import { drawEvent, type DrawDeps } from "./event-draw.ts";
import { offerFor, type Applied, type OfferDeps } from "./event-offers.ts";
import { FLAG } from "./flags.ts";
import { hasInnerPeace, offerPeace, usePeace } from "./inner-peace.ts";
import type { ActorDocument } from "./types.ts";

export interface EventDeps extends DrawDeps, ApplyDeps, OfferDeps {
  /** After an attack's card: visiting casters leave (docs/PLAN.md 8.6). */
  readonly onAttack?: (
    character: ActorDocument,
    bastion: ActorDocument,
  ) => Promise<void>;
}

const T = `${MODULE_ID}.events`;

async function applyEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<Applied> {
  const offer = offerFor(kind, character, bastion, deps);
  if (offer) return offer;
  return { lines: await plainEventLines(kind, character, bastion, deps) };
}

/**
 * Applies an event as rolled and posts its card: a roll's, an
 * Extraordinary Opportunity's new roll, or the event picked with Inner
 * Peace. Runs on the active GM's client.
 */
export async function applyRolledEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
): Promise<void> {
  const applied = await applyEvent(kind, character, bastion, deps);
  const title = deps.port.localize(`${T}.names.${kind}`);
  await deps.port.createChatMessage(
    eventCardData(character, title, applied.lines, {
      [FLAG.card]: "event",
      event: kind,
      ...(applied.ledgerId ? { [FLAG.ledgerId]: applied.ledgerId } : {}),
      ...(applied.choiceId ? { [FLAG.choiceId]: applied.choiceId } : {}),
    }),
  );
  if (kind === "attack") await deps.onAttack?.(character, bastion);
}

/**
 * Rolls the character's Bastion Event (twice with Inner Peace) and
 * applies what the module can; events that need the owner's answer leave
 * a choice (docs/PLAN.md 8.7). Runs on the active GM's client. Returns
 * the event applied, or undefined while Inner Peace waits for a pick.
 */
export async function rollBastionEvent(
  character: ActorDocument,
  deps: EventDeps,
): Promise<EventKind | undefined> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return undefined;
  const first = await drawEvent(deps);
  if (hasInnerPeace(bastion)) {
    const second = await drawEvent(deps);
    if (second !== first) {
      const offered = await offerPeace(
        character,
        bastion,
        [first, second],
        deps,
      );
      if (offered) return undefined;
    }
    await usePeace(bastion);
  }
  await applyRolledEvent(first, character, bastion, deps);
  return first;
}
