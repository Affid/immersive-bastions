import { roomKind } from "../domain/room-kind.ts";
import { storehouseRaise, tradeLimited } from "../domain/storehouse.ts";
import { isFacility, type ActorDocument, type FacilityItem } from "./types.ts";

/**
 * The Storehouse's limits by level, written (docs/PLAN-PLAY-FIXES.md 4):
 * in the GM's chunk, on the active GM's client (`storehouse-watch.ts`).
 * The DMG's Storehouse and the Kundarak Vault, by room kind, so no other
 * book room counts; a number is only raised, never lowered.
 */

const storehousesOf = (character: ActorDocument): FacilityItem[] =>
  (character.items.filter(isFacility) as FacilityItem[]).filter((facility) =>
    tradeLimited(roomKind(facility)),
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
    roomKind(facility),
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

/** Raises the character's Storehouses and Vaults to its level's limits. */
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
