import { isExpired, isSpent } from "../domain/charms.ts";
import type { FoundryPort } from "./port.ts";
import { restItemOf } from "./rest-items.ts";
import type { ItemDocument } from "./types.ts";

/**
 * Charms and Theater dice that have ended (docs/PLAN.md 8.6, M6 part 3):
 * removed by the active GM's client, in the GM's chunk, once their uses
 * are spent or a facility charm's 7 days are over.
 */
const usesOf = (item: ItemDocument): { max?: unknown; spent?: unknown } =>
  (item.system as { uses?: { max?: unknown; spent?: unknown } } | null)?.uses ??
  {};

function ended(item: ItemDocument, now: number): boolean {
  const flag = restItemOf(item);
  return flag !== undefined && (isExpired(flag, now) || isSpent(usesOf(item)));
}

/** Removes the item if it is still there and spent. */
export async function removeIfSpent(item: ItemDocument): Promise<void> {
  const still = item.parent?.items.get(item.id);
  if (still && restItemOf(still) && isSpent(usesOf(still)))
    await still.delete?.();
}

/** Removes every character's ended charms and dice. */
export async function sweepRestItems(
  port: Pick<FoundryPort, "characters" | "worldTime">,
): Promise<void> {
  const now = port.worldTime();
  for (const actor of port.characters())
    for (const item of actor.items.filter((i) => ended(i, now)))
      await item.delete?.();
}
