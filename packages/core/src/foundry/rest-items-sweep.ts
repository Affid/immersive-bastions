import { MODULE_ID } from "../constants.ts";
import { isExpired, isSpent } from "../domain/charms.ts";
import { logError } from "../log.ts";
import { CHARM_FROM, useEffectsOf } from "./charm-build.ts";
import type { FoundryPort } from "./port.ts";
import { restItemOf } from "./rest-items.ts";
import type { ChatMessageDocument, ItemDocument } from "./types.ts";

/**
 * Charms and Theater dice that have ended (docs/PLAN.md 8.6, M6 part 3):
 * removed by the active GM's client, in the GM's chunk, once their uses
 * are spent or a facility charm's days are over. A spent timed charm
 * first puts its use's effect on its holder, once, even when its removal
 * fails and a later sweep tries again (docs/PLAN.md 13, item 339).
 * Each card that used the charm, or a spell dnd5e cached for its casts,
 * first keeps a copy of it, as dnd5e does for an item it destroys, so the
 * card's buttons and effects still work once it is gone.
 */

/** The chat messages the GM's client can read. */
export type Messages = () => readonly ChatMessageDocument[];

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

/** The item a dnd5e card was made for. */
function cardItem(message: ChatMessageDocument): unknown {
  const system = message.system as { item?: { uuid?: unknown } } | null;
  return system?.item?.uuid ?? message.getFlag("dnd5e", "item.uuid");
}

/** The item, and the spells dnd5e cached for its casts, deleted with it. */
function goingWith(item: ItemDocument): readonly ItemDocument[] {
  const prefix = `.Item.${item.id}.`;
  const cached =
    item.parent?.items.filter((other) => {
      const of = other.getFlag("dnd5e", "cachedFor");
      return typeof of === "string" && of.startsWith(prefix);
    }) ?? [];
  return [item, ...cached];
}

/**
 * dnd5e's copy of a deleted item, on each of its cards that has none. A
 * card that can't be updated (deleted meanwhile) is logged and skipped,
 * so the charm still ends.
 */
async function keepOnCards(
  item: ItemDocument,
  messages: Messages,
): Promise<void> {
  const going = goingWith(item);
  for (const message of messages()) {
    const named = going.find((doc) => doc.uuid === cardItem(message));
    if (named && message.getFlag("dnd5e", "item.data") === undefined)
      await message
        .update({ "flags.dnd5e.item.data": named.toObject() })
        .catch(logError);
  }
}

/** Items being ended: the watch and the sweep may both reach one. */
const ending = new Set<string>();

async function endItem(item: ItemDocument, messages: Messages): Promise<void> {
  if (ending.has(item.uuid)) return;
  ending.add(item.uuid);
  try {
    await keepOnCards(item, messages);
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
export async function removeIfSpent(
  item: ItemDocument,
  messages: Messages,
): Promise<void> {
  const still = item.parent?.items.get(item.id);
  if (still && restItemOf(still) && isSpent(usesOf(still)))
    await endItem(still, messages);
}

/** Removes every character's ended charms and dice. */
export async function sweepRestItems(
  port: Pick<FoundryPort, "characters" | "worldTime">,
  messages: Messages,
): Promise<void> {
  const now = port.worldTime();
  for (const actor of port.characters())
    for (const item of actor.items.filter((i) => ended(i, now)))
      await endItem(item, messages);
}
