import { MODULE_ID } from "../constants.ts";
import type { EventKind } from "../domain/events.ts";
import { findBastionActor } from "./bastion-actor.ts";
import { plainEventLines, type ApplyDeps } from "./event-apply.ts";
import { eventCardData } from "./event-card.ts";
import { drawEvent, type DrawDeps } from "./event-draw.ts";
import { offerFor, type Applied } from "./event-offers.ts";
import { FLAG } from "./flags.ts";
import { holdEvent, type HoldDeps } from "./event-held.ts";
import { hasInnerPeace, offerPeace, usePeace } from "./inner-peace.ts";
import type { ActorDocument } from "./types.ts";

export interface EventDeps extends DrawDeps, ApplyDeps, HoldDeps {
  /**
   * After an attack's card: visiting casters leave (docs/PLAN.md 8.6).
   * `turn`: the GM's turn count the attack was rolled in, when known.
   */
  readonly onAttack?: (
    character: ActorDocument,
    bastion: ActorDocument,
    turn?: number,
  ) => Promise<void>;
}

const T = `${MODULE_ID}.events`;

/** The turn an event was rolled in; none when a GM confirms one without it. */
function turnFlag(
  bastion: ActorDocument,
  deps: EventDeps,
  confirmed: boolean,
  rolledIn: number | undefined,
): { turn?: number } {
  if (rolledIn !== undefined) return { turn: rolledIn };
  return !confirmed && deps.turnOf ? { turn: deps.turnOf(bastion) } : {};
}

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
 * Peace. With "Confirm event effects" on, one that changes the bastion is
 * held for a GM instead, unless a GM confirmed it or its wait ended.
 * The card carries the GM's turn count it was rolled in, for the turn
 * log: now, or the held choice's when a GM applies it (`rolledIn`).
 * Runs on the active GM's client.
 */
export async function applyRolledEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: EventDeps,
  confirmed = false,
  rolledIn?: number,
): Promise<void> {
  if (!confirmed && (await holdEvent(kind, character, bastion, deps))) return;
  const applied = await applyEvent(kind, character, bastion, deps);
  const title = deps.port.localize(`${T}.names.${kind}`);
  await deps.port.createChatMessage(
    eventCardData(character, title, applied.lines, {
      [FLAG.card]: "event",
      event: kind,
      ...turnFlag(bastion, deps, confirmed, rolledIn),
      ...(applied.ledgerId ? { [FLAG.ledgerId]: applied.ledgerId } : {}),
      ...(applied.choiceId ? { [FLAG.choiceId]: applied.choiceId } : {}),
    }),
  );
  if (kind === "attack")
    await deps.onAttack?.(
      character,
      bastion,
      rolledIn ?? deps.turnOf?.(bastion),
    );
}

/**
 * Rolls the character's Bastion Event (twice with Inner Peace) and
 * applies what the module can; events that need the owner's answer leave
 * a choice, and with "Confirm event effects" on, events that change the
 * bastion wait for a GM (docs/PLAN.md 8.7). Runs on the active GM's
 * client. Returns the event rolled, applied or held, or undefined while
 * Inner Peace waits for a pick.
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
