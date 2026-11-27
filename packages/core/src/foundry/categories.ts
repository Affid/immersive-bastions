import type { MagicCategory } from "../domain/caps.ts";

/**
 * Which DMG magic item category an item belongs to. Three layers, first
 * match wins (docs/PLAN.md, 8.5): the GM's overrides, the DMG module's
 * category tables, then a guess from the item's type.
 */
export interface CategoryItem {
  readonly uuid: string;
  readonly name: string;
  readonly type: string;
  /** dnd5e's item subtype, `system.type.value`. */
  readonly subtype: string;
  /** The compendium item it was made from, if any. */
  readonly sourceUuid?: string;
}

export interface TableData {
  readonly name: string;
  readonly results: readonly { readonly description?: string | null }[];
}

const TABLE_PREFIX: Readonly<Record<string, MagicCategory>> = {
  "arcana - ": "arcana",
  "armaments - ": "armaments",
  "implements - ": "implements",
  "relics - ": "relics",
};

const UUID_LINK = /@UUID\[([^\]]+)\]/g;

export function linkedUuids(text: string): readonly string[] {
  return [...text.matchAll(UUID_LINK)].flatMap((m) => (m[1] ? [m[1]] : []));
}

function tableCategory(name: string): MagicCategory | undefined {
  const lower = name.toLowerCase();
  const prefix = Object.keys(TABLE_PREFIX).find((p) => lower.startsWith(p));
  return prefix ? TABLE_PREFIX[prefix] : undefined;
}

/** Item uuid to category, from the DMG's "Arcana - Common" style tables. */
export function indexTables(
  tables: readonly TableData[],
): ReadonlyMap<string, MagicCategory> {
  const index = new Map<string, MagicCategory>();
  for (const table of tables) {
    const category = tableCategory(table.name);
    if (!category) continue;
    for (const result of table.results)
      for (const uuid of linkedUuids(result.description ?? ""))
        index.set(uuid, category);
  }
  return index;
}

const ARMAMENT_SUBTYPES: ReadonlySet<string> = new Set([
  "light",
  "medium",
  "heavy",
  "shield",
  "ammo",
]);
const ARCANA_SUBTYPES: ReadonlySet<string> = new Set(["wand", "rod"]);

/** A guess from dnd5e's item type; undefined when there's no good one. */
export function guessCategory(item: CategoryItem): MagicCategory | undefined {
  if (item.type === "weapon") return "armaments";
  if (ARMAMENT_SUBTYPES.has(item.subtype)) return "armaments";
  if (ARCANA_SUBTYPES.has(item.subtype)) return "arcana";
  return undefined;
}

export interface CategoryLookup {
  /** GM overrides, keyed by item uuid or lower-case name. */
  readonly overrides: Readonly<Record<string, MagicCategory>>;
  readonly tables: ReadonlyMap<string, MagicCategory>;
}

export function resolveCategory(
  item: CategoryItem,
  lookup: CategoryLookup,
): MagicCategory | undefined {
  const keys = [item.uuid, item.sourceUuid, item.name.toLowerCase()];
  for (const key of keys)
    if (key && lookup.overrides[key]) return lookup.overrides[key];
  for (const key of [item.uuid, item.sourceUuid])
    if (key && lookup.tables.has(key)) return lookup.tables.get(key);
  return guessCategory(item);
}
