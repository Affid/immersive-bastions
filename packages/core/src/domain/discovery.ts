/**
 * Magical Discovery (docs/PLAN.md 8.7): the owner picks an Uncommon potion,
 * or a spell for an Uncommon spell scroll (levels 2 and 3 by dnd5e's base
 * scrolls). The GM's client checks the picked item with these.
 */

/** The spell levels whose scrolls are Uncommon. */
export const SCROLL_LEVELS = Object.freeze({ min: 2, max: 3 });

interface ItemFacts {
  readonly type?: unknown;
  readonly system?: {
    readonly type?: { readonly value?: unknown };
    /** dnd5e 6.1 reads this from `system.rarities`. */
    readonly rarity?: unknown;
    readonly level?: unknown;
  };
}

export function isDiscoveryPotion(item: ItemFacts): boolean {
  return (
    item.type === "consumable" &&
    item.system?.type?.value === "potion" &&
    item.system.rarity === "uncommon"
  );
}

export function isScrollSpell(spell: ItemFacts): boolean {
  const level = spell.system?.level;
  return (
    spell.type === "spell" &&
    typeof level === "number" &&
    level >= SCROLL_LEVELS.min &&
    level <= SCROLL_LEVELS.max
  );
}
