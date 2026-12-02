import { presentKeys, type FacilityItemData } from "../domain/facility-make.ts";

/**
 * The world compendium the facility maker fills (docs/PLAN.md 8.12),
 * over the running Foundry: what it holds, and making it and its items.
 * Players see it at Observer, so dnd5e's Compendium Browser finds its
 * facilities for their Choose buttons. In the facility maker's chunk.
 */

export interface FacilityStore {
  /** The facilities the compendium holds, by `kind:subtype`. */
  present(): Promise<ReadonlySet<string>>;
  /** Makes the compendium if needed, then the items; how many it made. */
  make(items: readonly FacilityItemData[]): Promise<number>;
  /** The DMG module is on, with facilities of its own. */
  dmgActive(): boolean;
}

/** The compendium's name; it lives in the world, `world.bastion-facilities`. */
export const FACILITY_PACK = "bastion-facilities";
const COLLECTION = `world.${FACILITY_PACK}`;
const DMG = "dnd-dungeon-masters-guide";

interface Pack {
  readonly collection: string;
  readonly locked: boolean;
  getIndex(options: object): Promise<Iterable<unknown>>;
  configure(settings: object): Promise<unknown>;
}

interface StoreGlobals {
  game: {
    packs: { get(id: string): Pack | undefined };
    modules: { get(id: string): { active?: boolean } | undefined };
  };
  foundry: {
    documents: {
      collections: {
        CompendiumCollection: {
          createCompendium(metadata: object): Promise<Pack>;
        };
      };
    };
  };
  CONFIG: {
    Item: {
      documentClass: {
        createDocuments(data: object[], options: object): Promise<unknown[]>;
      };
    };
  };
}

const g = (): StoreGlobals => globalThis as unknown as StoreGlobals;

async function packFor(label: string): Promise<Pack> {
  const found = g().game.packs.get(COLLECTION);
  if (found) return found;
  const made =
    await g().foundry.documents.collections.CompendiumCollection.createCompendium(
      { label, name: FACILITY_PACK, type: "Item" },
    );
  await made.configure({
    ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" },
  });
  return made;
}

/** Locks the pack after a failed write, keeping that write's error. */
async function lockAgain(pack: Pack, cause: unknown): Promise<never> {
  try {
    await pack.configure({ locked: true });
  } catch (error: unknown) {
    throw new AggregateError(
      [cause, error],
      "Facility items not made, and the compendium left unlocked",
      { cause: error },
    );
  }
  throw cause;
}

/** Writes into a pack the GM may have locked, and locks it again after. */
async function intoPack(
  pack: Pack,
  items: readonly FacilityItemData[],
): Promise<number> {
  const relock = pack.locked;
  if (relock) await pack.configure({ locked: false });
  const made = await g()
    .CONFIG.Item.documentClass.createDocuments(
      items.map((item) => structuredClone(item)),
      { pack: pack.collection },
    )
    .catch(async (error: unknown) => {
      if (relock) return lockAgain(pack, error);
      throw error;
    });
  if (relock) await pack.configure({ locked: true });
  return made.length;
}

/** The store over the running Foundry; `label` names a new compendium. */
export function liveFacilityStore(label: () => string): FacilityStore {
  return {
    present: async () => {
      const pack = g().game.packs.get(COLLECTION);
      if (!pack) return new Set();
      return presentKeys(await pack.getIndex({ fields: ["system.type"] }));
    },
    make: async (items) => {
      if (items.length === 0) return 0;
      return intoPack(await packFor(label()), items);
    },
    dmgActive: () => g().game.modules.get(DMG)?.active === true,
  };
}
