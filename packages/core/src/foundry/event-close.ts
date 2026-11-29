import { dueChoices } from "../domain/event-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { EventDeps } from "./bastion-events.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { applyEnds, endChoice } from "./event-end.ts";
import type { ActorDocument } from "./types.ts";

export interface CloseDeps extends EventDeps {
  readonly turnOf: (bastion: ActorDocument) => number;
}

/**
 * At a turn's end, before its own event (active GM, in the character's
 * queue): choices made in an earlier turn lapse (docs/PLAN.md 8.7).
 */
export async function closeDueChoices(
  character: ActorDocument,
  deps: CloseDeps,
): Promise<void> {
  const bastion = findBastionActor(character, deps.port);
  if (!bastion) return;
  const due = dueChoices(readEventChoices(bastion), deps.turnOf(bastion));
  if (due.length === 0) return;
  const ends = due.map((choice) =>
    endChoice(choice, "lapse", character, bastion, deps.port),
  );
  await applyEnds(character, bastion, ends, deps, "lapse");
}
