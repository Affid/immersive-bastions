import { MODULE_ID } from "../constants.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import { takesEffect, type EventKind } from "../domain/events.ts";
import { deletion } from "./deletion.ts";
import { eventCardData } from "./event-card.ts";
import { choiceKey, writeChoice, type OfferDeps } from "./event-offers.ts";
import { FLAG } from "./flags.ts";
import type { ModuleSettings } from "./settings.ts";
import type { ActorDocument } from "./types.ts";

/**
 * "Confirm event effects" (docs/PLAN.md 8.7): an event that changes the
 * bastion waits, as a `held` choice, for a GM's Apply or Dismiss. Only
 * the GMs see it until it applies. In the GM's services chunk.
 */
export interface HoldDeps extends OfferDeps {
  readonly settings: () => ModuleSettings;
  /** The GM users, for the cards only they see. */
  readonly gmIds: () => readonly string[];
}

const T = `${MODULE_ID}.events`;

function gmCard(
  character: ActorDocument,
  kind: EventKind,
  line: string,
  flags: Readonly<Record<string, unknown>>,
  deps: HoldDeps,
): object {
  const title = deps.port.localize(`${T}.names.${kind}`);
  return {
    ...eventCardData(character, title, [line], { event: kind, ...flags }),
    whisper: [...deps.gmIds()],
  };
}

/**
 * Holds the event for a GM when the setting is on and the event changes
 * the bastion. False when it must apply now: the setting is off, the
 * event asks nobody, or the bastion has as many open choices as it may.
 */
export async function holdEvent(
  kind: EventKind,
  character: ActorDocument,
  bastion: ActorDocument,
  deps: HoldDeps,
): Promise<boolean> {
  if (!deps.settings().confirmEvents || !takesEffect(kind)) return false;
  const choiceId = await writeChoice(bastion, "held", deps, { event: kind });
  if (!choiceId) return false;
  const line = deps.port.localize(`${T}.held.waiting`);
  await deps.port.createChatMessage(
    gmCard(
      character,
      kind,
      line,
      { [FLAG.card]: "held", [FLAG.choiceId]: choiceId },
      deps,
    ),
  );
  return true;
}

/** A GM's Dismiss: the choice ends, nothing happens, the GMs are told. */
export async function dismissHeld(
  character: ActorDocument,
  bastion: ActorDocument,
  choice: EventChoice,
  deps: HoldDeps,
): Promise<void> {
  await bastion.update({ [choiceKey(choice.id)]: deletion() });
  const kind = choice.event ?? "all-is-well";
  const line = deps.port.localize(`${T}.held.dismissed`);
  await deps.port.createChatMessage(
    gmCard(character, kind, line, { [FLAG.card]: "dismissed" }, deps),
  );
}
