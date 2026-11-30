import { MODULE_ID } from "../constants.ts";
import type { EventChoice } from "../domain/event-choices.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { ChoiceDeps } from "./choice-buttons.ts";
import { readEventChoices } from "./event-choices-read.ts";
import { EVENT_ANSWER_ACTION } from "./event-wiring.ts";
import type { ActorDocument } from "./types.ts";

/**
 * Events held for the GM's Apply or Dismiss (docs/PLAN.md 8.7), as the
 * Turn Console lists them, and its "Apply all". In the console's chunk.
 */
export function heldEvents(bastion: ActorDocument): readonly EventChoice[] {
  return Object.values(readEventChoices(bastion))
    .filter((choice) => choice.kind === "held" && choice.event !== undefined)
    .sort((a, b) => a.turn - b.turn);
}

/**
 * Applies every held event, character by character and oldest first, one
 * request each, as each Apply button would. Stops at the first refusal
 * and tells it; otherwise says how many applied.
 */
export async function applyAllHeld(
  characters: readonly ActorDocument[],
  deps: ChoiceDeps,
): Promise<void> {
  let applied = 0;
  for (const character of characters) {
    const bastion = findBastionActor(character, deps.port);
    for (const choice of bastion ? heldEvents(bastion) : []) {
      const answer = await deps.askGm(EVENT_ANSWER_ACTION, {
        characterUuid: character.uuid,
        choiceId: choice.id,
        answer: { how: "apply" },
      });
      if (!answer.ok || answer.value !== "applied") {
        deps.tell(answer, `${MODULE_ID}.events.outcome`);
        return;
      }
      applied += 1;
    }
  }
  deps.port.notify(
    "info",
    deps.port.localize(`${MODULE_ID}.console.appliedAll`, {
      count: String(applied),
    }),
  );
}
