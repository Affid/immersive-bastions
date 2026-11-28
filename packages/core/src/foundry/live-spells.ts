/**
 * dnd5e's Wizard spell list (docs/PLAN.md 8.6), for the Teleportation
 * Circle's caster: the GM's client checks a spell against it, and the
 * Bastion window locks the Compendium Browser on it. dnd5e loads its lists
 * after `ready`, so this waits for its registry.
 */

/** A dnd5e spell list, as the circle reads it. */
export interface SpellList {
  /** By uuid; a world copy matches through its compendium source. */
  has(spell: object): boolean;
  /** The listed spells' identifiers (`system.identifier`). */
  readonly identifiers: ReadonlySet<string>;
}

/** The Wizard list once dnd5e's registry is ready; undefined without one. */
export type WizardList = () => Promise<SpellList | undefined>;

interface RegistryGlobals {
  dnd5e?: {
    registry?: {
      readonly ready?: unknown;
      readonly spellLists?: {
        forType(type: string, identifier: string): SpellList | null;
      };
    };
  };
}

export const liveWizardList: WizardList = async () => {
  const registry = (globalThis as RegistryGlobals).dnd5e?.registry;
  if (!registry) return undefined;
  await registry.ready;
  return registry.spellLists?.forType("class", "wizard") ?? undefined;
};
