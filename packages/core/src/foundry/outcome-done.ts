import type { OutcomeKind } from "../domain/outcomes.ts";
import { researchDone, type OutcomeDeps } from "./research-done.ts";
import { trainingDone } from "./training-done.ts";
import { giftDone } from "./gift-done.ts";
import { theaterDone } from "./theater-done.ts";
import type { FacilityItem } from "./types.ts";
import { winningsDone } from "./winnings-done.ts";

/**
 * An order with an outcome of its own finished (docs/PLAN.md 8.6): the
 * lore rooms' research and the Gaming Hall's trade. On the active GM's
 * client, from the GM's chunk, in the character's queue. The entry names
 * the kind from its recipe table; importing that table here would make
 * the bundler split shared code out of the entry.
 */
export async function outcomeDone(
  facility: FacilityItem,
  kind: OutcomeKind,
  deps: OutcomeDeps,
): Promise<void> {
  if (kind === "research") await researchDone(facility, deps);
  else if (kind === "training") await trainingDone(facility, deps);
  else if (kind === "gift") await giftDone(facility, deps);
  else if (kind === "theater") await theaterDone(facility, deps);
  else await winningsDone(facility, deps);
}
