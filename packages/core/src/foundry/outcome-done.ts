import type { OutcomeKind } from "../domain/outcomes.ts";
import { bookOutcomeDone, type BookOutcomeDeps } from "./book-outcome-done.ts";
import { harperDone } from "./harper-done.ts";
import { manifestDone } from "./manifest-done.ts";
import { favorDone } from "./outpost-done.ts";
import { researchDone } from "./research-done.ts";
import { trainingDone } from "./training-done.ts";
import { giftDone } from "./gift-done.ts";
import { theaterDone } from "./theater-done.ts";
import { tournamentDone } from "./tournament-done.ts";
import { travelDone } from "./travel-done.ts";
import type { FacilityItem } from "./types.ts";
import { winningsDone } from "./winnings-done.ts";

/**
 * An order with an outcome of its own finished (docs/PLAN.md 8.6): the
 * lore rooms' research, the Gaming Hall's trade, the Empower orders, and
 * the Heroes of Faerûn rooms' (`book-outcome-done.ts`, the Tournament
 * Field's in `tournament-done.ts`), the Manifest Zone's charm
 * (`manifest-done.ts`), the Dragonmark Outpost's House Favor
 * (`outpost-done.ts`), a helm's Travel (`travel-done.ts`). On the active GM's
 * client, from the GM's chunk, in the character's queue. The entry names
 * the kind from its recipe table; importing that table here would make
 * the bundler split shared code out of the entry.
 */
export async function outcomeDone(
  facility: FacilityItem,
  kind: OutcomeKind,
  deps: BookOutcomeDeps,
): Promise<void> {
  if (kind === "den" || kind === "reconnaissance")
    await bookOutcomeDone(facility, kind, deps);
  else if (kind === "harper") await harperDone(facility, deps);
  else if (kind === "research") await researchDone(facility, deps);
  else if (kind === "training") await trainingDone(facility, deps);
  else if (kind === "gift") await giftDone(facility, deps);
  else if (kind === "theater") await theaterDone(facility, deps);
  else if (kind === "tournament") await tournamentDone(facility, deps);
  else if (kind === "manifest") await manifestDone(facility, deps);
  else if (kind === "favor") await favorDone(facility, deps);
  else if (kind === "travel") await travelDone(facility, deps);
  else await winningsDone(facility, deps);
}
