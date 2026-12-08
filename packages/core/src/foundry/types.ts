/**
 * Narrow shapes of the Foundry and dnd5e documents the module touches.
 * Kept to what the code reads and writes; shapes follow Foundry v14 and
 * dnd5e 6.1. Values from documents are checked where they cross in.
 */
import type { Coins } from "../domain/money.ts";

export interface FlagDocument {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  getFlag(scope: string, key: string): unknown;
  setFlag(scope: string, key: string, value: unknown): Promise<unknown>;
  unsetFlag(scope: string, key: string): Promise<unknown>;
  update(data: object, options?: object): Promise<unknown>;
  delete?(): Promise<unknown>;
}

export interface FacilitySystem {
  readonly type: { readonly value: string; readonly subtype: string };
  /** dnd5e's identifier; the setting books' rooms go by it (8.13). */
  readonly identifier?: string;
  readonly progress: {
    readonly value: number;
    readonly max: number | null;
    readonly order: string;
    readonly paid: boolean;
  };
  readonly craft: { readonly item: string | null; readonly quantity: number };
  readonly disabled: boolean;
  readonly defenders?: {
    readonly value: readonly string[];
    readonly max: number | null;
  };
  readonly trade?: {
    /** Goods' worth and its limit in gold, or stocked for Fully Stock. */
    readonly stock?: {
      readonly stocked?: boolean;
      readonly value?: number | null;
      readonly max?: number | null;
    };
    /** A sale's premium, in percent. */
    readonly profit?: number | null;
    /** Livestock, as Actor UUIDs, and their places. */
    readonly creatures?: {
      readonly value?: readonly string[];
      readonly max?: number | null;
    };
    /** A deal waiting for the order to complete. */
    readonly pending?: {
      readonly operation?: string | null;
      readonly value?: number | null;
      readonly creatures?: readonly string[];
      readonly stocked?: boolean;
    };
  };
  readonly building?: { readonly built?: boolean; readonly size?: string };
  /** cramped, roomy or vast. */
  readonly size?: string;
  readonly hirelings?: {
    readonly value: readonly string[];
    readonly max: number | null;
  };
}

export interface ItemDocument extends FlagDocument {
  readonly type: string;
  readonly parent: ActorDocument | null;
  readonly system: unknown;
  toObject(): Record<string, unknown>;
}

export interface FacilityItem extends ItemDocument {
  readonly type: "facility";
  readonly system: FacilitySystem;
}

export interface ItemCollection {
  get(id: string): ItemDocument | undefined;
  filter(test: (item: ItemDocument) => boolean): ItemDocument[];
  find(test: (item: ItemDocument) => boolean): ItemDocument | undefined;
}

export interface ActorDocument extends FlagDocument {
  readonly type: string;
  readonly img?: string | null;
  readonly ownership: Readonly<Record<string, number>>;
  readonly folder: { readonly id: string; readonly name?: string } | null;
  readonly items: ItemCollection;
  readonly system: {
    readonly currency?: Coins;
    readonly details?: { readonly level?: number };
  };
  createEmbeddedDocuments(
    type: "Item",
    data: readonly object[],
    options?: object,
  ): Promise<ItemDocument[]>;
  updateEmbeddedDocuments(
    type: "Item",
    updates: readonly object[],
    options?: object,
  ): Promise<unknown>;
}

export interface ChatMessageDocument extends FlagDocument {
  readonly type: string;
  readonly system: unknown;
  readonly speaker: { readonly actor?: string | null };
  readonly author?: { readonly id?: string; readonly isGM?: boolean } | null;
  updateSource(changes: object): unknown;
}

/** An actor's items as a plain list. */
export function itemsOf(actor: ActorDocument): ItemDocument[] {
  return actor.items.filter(() => true);
}

export function isFacility(
  item: ItemDocument | undefined,
): item is FacilityItem {
  return item?.type === "facility";
}

/** A loaded actor; a compendium index entry has no flags to read. */
export function loadedActor(doc: unknown): ActorDocument | undefined {
  const actor = doc as Partial<ActorDocument> | null | undefined;
  return typeof actor?.getFlag === "function"
    ? (actor as ActorDocument)
    : undefined;
}
