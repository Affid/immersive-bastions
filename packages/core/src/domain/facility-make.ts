import { MODULE_ID } from "../constants.ts";
import { FACILITY_KIT, type FacilityKitRow } from "./facility-kit.ts";

/**
 * What the facility maker makes (docs/PLAN.md 8.12): the rows of the
 * facility table a compendium doesn't hold yet, and each one's item data
 * in dnd5e's facility shape. dnd5e makes the order activities itself.
 */

/** A facility by kind and subtype: `special:smithy`. */
export const facilityKey = (row: Pick<FacilityKitRow, "kind" | "subtype">) =>
  `${row.kind}:${row.subtype}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The facilities a compendium's index entries hold, by key. */
export function presentKeys(index: Iterable<unknown>): ReadonlySet<string> {
  const keys = [...index].flatMap((entry) => {
    if (!isRecord(entry) || entry.type !== "facility") return [];
    const system = entry.system;
    const type = isRecord(system) ? system.type : undefined;
    if (!isRecord(type)) return [];
    const { value, subtype } = type;
    return (value === "special" || value === "basic") &&
      typeof subtype === "string"
      ? [`${value}:${subtype}`]
      : [];
  });
  return new Set(keys);
}

/** The table's rows not among the keys given. */
export function missingRows(
  present: ReadonlySet<string>,
): readonly FacilityKitRow[] {
  return FACILITY_KIT.filter((row) => !present.has(facilityKey(row)));
}

export interface FacilityWords {
  /** dnd5e's name for it, in the world's language. */
  readonly name: string;
  /** Its description, as HTML, already escaped. */
  readonly description: string;
}

export interface FacilityItemData {
  readonly name: string;
  readonly type: "facility";
  readonly img: string;
  readonly system: Readonly<Record<string, unknown>>;
  readonly flags: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

function tradeOf(row: FacilityKitRow): Record<string, unknown> {
  const trade = row.trade;
  if (!trade) return {};
  return {
    trade: {
      profit: trade.profit,
      ...(trade.stock ? { stock: { max: trade.stock } } : {}),
      ...(trade.creatures ? { creatures: { max: trade.creatures } } : {}),
    },
  };
}

/** A special facility's mechanics past its kind, size and level. */
function specialOf(row: FacilityKitRow): Record<string, unknown> {
  return {
    order: row.order,
    ...(row.enlargeable ? { enlargeable: true } : {}),
    hirelings: { max: row.hirelings },
    ...(row.defenders ? { defenders: { max: row.defenders } } : {}),
    ...tradeOf(row),
  };
}

/** The item to create for a row, marked as the module's. */
export function facilityItemData(
  row: FacilityKitRow,
  words: FacilityWords,
): FacilityItemData {
  return {
    name: words.name,
    type: "facility",
    img: row.icon,
    system: {
      type: { value: row.kind, subtype: row.subtype },
      size: row.size,
      level: row.level,
      ...(row.kind === "special" ? specialOf(row) : {}),
      description: { value: words.description },
    },
    flags: { [MODULE_ID]: { madeFacility: true } },
  };
}
