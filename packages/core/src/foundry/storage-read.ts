import { MODULE_ID } from "../constants.ts";
import { flag, FLAG } from "./flags.ts";
import { goodsLine } from "./trade-text.ts";
import {
  isFacility,
  type ActorDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";

/**
 * What the Storage tab shows (docs/PLAN-PLAY-FIXES.md 7): a section per
 * facility with something stored, in the character's order, its goods
 * for a facility that trades in them, then the general storage; and the
 * facilities with nothing stored, by name. A storage's own items only: a
 * container inside it is one row, opened rather than taken, since Take
 * leaves containers in storage (docs/PLAN.md 8.3).
 */

type Localize = (
  key: string,
  data?: Readonly<Record<string, string>>,
) => string;

export interface StoredRow {
  readonly id: string;
  readonly uuid: string;
  readonly name: string;
  readonly img: string;
  readonly quantity: number;
  /** A container inside the storage: opened, not taken. */
  readonly container: boolean;
}

export interface StorageSection {
  /** The storage's container, or null for goods with no items yet. */
  readonly containerId: string | null;
  readonly name: string;
  readonly rows: readonly StoredRow[];
  /** A facility's goods, a sum rather than items. */
  readonly goods?: string;
  /** The general storage, for what belongs to no facility. */
  readonly general?: true;
}

export interface StorageModel {
  readonly sections: readonly StorageSection[];
  /** Facilities with nothing stored. */
  readonly empty: readonly string[];
}

interface Shown {
  readonly img?: string | null;
  readonly system: {
    readonly container?: unknown;
    readonly quantity?: unknown;
  };
}

function rowOf(item: ItemDocument): StoredRow {
  const { img, system } = item as ItemDocument & Shown;
  const quantity = system.quantity;
  return {
    id: item.id,
    uuid: item.uuid,
    name: item.name,
    img: img ?? "",
    quantity: typeof quantity === "number" ? quantity : 1,
    container: item.type === "container",
  };
}

/** The items lying directly in a storage container, by name. */
function rowsIn(bastion: ActorDocument, containerId: string): StoredRow[] {
  return bastion.items
    .filter((i) => (i as ItemDocument & Shown).system.container === containerId)
    .map(rowOf)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function storageOf(
  bastion: ActorDocument,
  test: (item: ItemDocument) => boolean,
): ItemDocument | undefined {
  return bastion.items.find((i) => i.type === "container" && test(i));
}

/** The goods line of a facility whose trade has a limit in gold. */
function goodsOf(facility: FacilityItem, l: Localize): string | undefined {
  const trade = facility.system.trade;
  const max = trade?.stock?.max;
  if (!trade || typeof max !== "number" || max <= 0) return undefined;
  const goods = goodsLine(trade, l);
  return goods ? l(`${MODULE_ID}.storage.goods`, { goods }) : undefined;
}

function roomSection(
  facility: FacilityItem,
  bastion: ActorDocument,
  l: Localize,
): StorageSection {
  const store = storageOf(
    bastion,
    (i) => flag(i, FLAG.facility) === facility.uuid,
  );
  const goods = goodsOf(facility, l);
  return {
    containerId: store?.id ?? null,
    name: facility.name,
    rows: store ? rowsIn(bastion, store.id) : [],
    ...(goods ? { goods } : {}),
  };
}

const hasSomething = (section: StorageSection): boolean =>
  section.rows.length > 0 || section.goods !== undefined;

export function readStorage(
  character: ActorDocument,
  bastion: ActorDocument,
  l: Localize,
): StorageModel {
  const rooms = (character.items.filter(isFacility) as FacilityItem[]).map(
    (f) => roomSection(f, bastion, l),
  );
  const general = storageOf(bastion, (i) => flag(i, FLAG.general) === true);
  const last: StorageSection | undefined = general && {
    containerId: general.id,
    name: l(`${MODULE_ID}.bastion.generalStorage`),
    rows: rowsIn(bastion, general.id),
    general: true,
  };
  return {
    sections: [...rooms, ...(last ? [last] : [])].filter(hasSomething),
    empty: rooms.filter((r) => !hasSomething(r)).map((r) => r.name),
  };
}
