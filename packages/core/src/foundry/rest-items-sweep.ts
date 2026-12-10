import { MODULE_ID } from "../constants.ts";
import { isExpired, isSpent } from "../domain/charms.ts";
import { CHARM_FROM, useEffectsOf } from "./charm-build.ts";
import type { FoundryPort } from "./port.ts";
import { restItemOf } from "./rest-items.ts";
import type { ItemDocument } from "./types.ts";

/**
 * Charms and Theater dice that have ended (docs/PLAN.md 8.6, M6 part 3):
 * removed by the active GM's client, in the GM's chunk, once their uses
 * are spent or a facility charm's days are over. A spent timed charm
 * first puts its use's effect on its holder, once, even when its removal
 * fails and a later sweep tries again (docs/PLAN-KHORVAIRE-ROOMS.md 6.1).
 */
const usesOf = (item: ItemDocument): { max?: unknown; spent?: unknown } =>
  (item.system as { uses?: { max?: unknown; spent?: unknown } } | null)?.uses ??
  {};

function ended(item: ItemDocument, now: number): boolean {
  const flag = restItemOf(item);
  return flag !== undefined && (isExpired(flag, now) || isSpent(usesOf(item)));
}

interface EffectHolder {
  readonly effects?: Iterable<Pick<ItemDocument, "getFlag">>;
  createEmbeddedDocuments(
    type: "ActiveEffect",
    data: readonly object[],
  ): Promise<unknown>;
}

/** The charm's use is on its holder already: a delete failed before. */
const usedOn = (holder: EffectHolder, item: ItemDocument): boolean =>
  [...(holder.effects ?? [])].some(
    (effect) => effect.getFlag(MODULE_ID, CHARM_FROM) === item.uuid,
  );

/** Items being ended: the watch and the sweep may both reach one. */
const ending = new Set<string>();

async function endItem(item: ItemDocument): Promise<void> {
  if (ending.has(item.uuid)) return;
  ending.add(item.uuid);
  try {
    const effects = isSpent(usesOf(item)) ? useEffectsOf(item) : [];
    const holder = item.parent as unknown as EffectHolder | null;
    if (holder && effects.length > 0 && !usedOn(holder, item))
      await holder.createEmbeddedDocuments("ActiveEffect", effects);
    await item.delete?.();
  } finally {
    ending.delete(item.uuid);
  }
}

/** Removes the item if it is still there and spent. */
export async function removeIfSpent(item: ItemDocument): Promise<void> {
  const still = item.parent?.items.get(item.id);
  if (still && restItemOf(still) && isSpent(usesOf(still)))
    await endItem(still);
}

/** Removes every character's ended charms and dice. */
export async function sweepRestItems(
  port: Pick<FoundryPort, "characters" | "worldTime">,
): Promise<void> {
  const now = port.worldTime();
  for (const actor of port.characters())
    for (const item of actor.items.filter((i) => ended(i, now)))
      await endItem(item);
}
