import { readTrainings, type Training } from "../domain/trainings.ts";
import { flag, FLAG } from "./flags.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The training choices waiting for the owner, oldest first (M6 part 2):
 * read on its own, so the Turn Console's chunk reaches no request code.
 */
export function waitingTrainings(bastion: ActorDocument): readonly Training[] {
  return Object.values(readTrainings(flag(bastion, FLAG.trainings))).sort(
    (a, b) => a.turn - b.turn,
  );
}
