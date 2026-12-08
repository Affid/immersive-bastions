import { roomKind } from "../domain/room-kind.ts";
import { STOREHOUSE, storehouseRaise } from "../domain/storehouse.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The Storehouse's limits by level, written (docs/PLAN-PLAY-FIXES.md 4):
 * in the GM's chunk, on the active GM's client (`storehouse-watch.ts`).
 * Only the DMG's Storehouse, by its room kind, so no setting book's room
 * counts; a number is only raised, never lowered.
 */

const storehousesOf = (character: ActorDocument): FacilityItem[] =>
  (character.items.filter(isFacility) as FacilityItem[]).filter(
    (facility) => roomKind(facility) === STOREHOUSE,
  );

/** dnd5e's paths of the numbers that rise. */
function updateOf(
  facility: FacilityItem,
  level: number,
): Readonly<Record<string, number>> {
  const trade = facility.system.trade;
  const raise = storehouseRaise(
    { stockMax: trade?.stock?.max ?? null, profit: trade?.profit ?? null },
    level,
  );
  return {
    ...(raise.stockMax === undefined
      ? {}
      : { "system.trade.stock.max": raise.stockMax }),
    ...(raise.profit === undefined
      ? {}
      : { "system.trade.profit": raise.profit }),
  };
}

/** Raises the character's Storehouses to the limits of its level. */
export async function raiseStorehouses(
  character: ActorDocument,
): Promise<void> {
  const level = character.system.details?.level ?? 0;
  for (const facility of storehousesOf(character)) {
    const update = updateOf(facility, level);
    if (Object.keys(update).length > 0) await facility.update(update);
  }
}

/** At the GM's login: every character's, one failure stopping no other. */
export async function raiseAllStorehouses(
  characters: readonly ActorDocument[],
  onError: (error: unknown) => void,
): Promise<void> {
  for (const character of characters)
    await raiseStorehouses(character).catch(onError);
}
