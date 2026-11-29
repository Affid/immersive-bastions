import type { ScrollMaker } from "./discovery-give.ts";

/**
 * dnd5e's own scroll maker (docs/PLAN.md 8.7), on the GM's client: a
 * scroll's item data from a compendium spell, without dnd5e's dialog.
 * The base scroll for the spell's level sets its rarity.
 */
interface ScrollGlobals {
  dnd5e?: {
    documents?: {
      Item5e?: {
        createScrollFromSpell?(
          spell: object,
          options: object,
          config: object,
        ): unknown;
      };
    };
  };
}

export const liveScrollMaker: ScrollMaker = async (spell) => {
  const item5e = (globalThis as ScrollGlobals).dnd5e?.documents?.Item5e;
  const made = (await item5e?.createScrollFromSpell?.(
    spell,
    {},
    { dialog: false },
  )) as { toObject?: () => object } | undefined;
  return typeof made?.toObject === "function" ? made.toObject() : undefined;
};
