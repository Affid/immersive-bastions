import type { CraftCandidate, MagicCategory } from "../domain/caps.ts";
import type { CraftItem } from "../domain/tool-crafts.ts";
import type { CategoryItem } from "./categories.ts";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

function hasProperty(properties: unknown, key: string): boolean {
  if (properties instanceof Set) return properties.has(key);
  return Array.isArray(properties) && properties.includes(key);
}

function activitiesOf(system: Record<string, unknown>): readonly unknown[] {
  const activities = system.activities;
  if (activities instanceof Map) return [...activities.values()];
  if (Array.isArray(activities)) return activities;
  return isRecord(activities) ? Object.values(activities) : [];
}

function spellLevel(doc: Record<string, unknown>): number | undefined {
  const flags = doc.flags;
  const stored =
    isRecord(flags) && isRecord(flags.dnd5e)
      ? flags.dnd5e.spellLevel
      : undefined;
  const value = isRecord(stored) ? (stored.value ?? stored.base) : stored;
  return typeof value === "number" ? value : undefined;
}

function sourceOf(doc: Record<string, unknown>): string | undefined {
  const stats = doc._stats;
  const fromStats = isRecord(stats) ? text(stats.compendiumSource) : "";
  if (fromStats) return fromStats;
  const flags = doc.flags;
  const core = isRecord(flags) && isRecord(flags.core) ? flags.core : undefined;
  return text(core?.sourceId) || undefined;
}

/** Whether dnd5e counts the item magical: `mgc`, or any rarity. */
export function isMagicDoc(doc: unknown): boolean {
  if (!isRecord(doc) || !isRecord(doc.system)) return false;
  const { system } = doc;
  return hasProperty(system.properties, "mgc") || text(system.rarity) !== "";
}

/**
 * An item as the tool lists see it (M6 part 4); undefined for anything
 * that isn't an item with system data. A world item with no identifier
 * of its own takes dnd5e's, made from its name.
 */
export function craftItemOf(doc: unknown): CraftItem | undefined {
  if (!isRecord(doc) || !isRecord(doc.system)) return undefined;
  const { system } = doc;
  const type = isRecord(system.type) ? system.type : {};
  return {
    identifier: text(system.identifier) || text(doc.identifier),
    type: text(doc.type),
    kind: text(type.value),
    subtype: text(type.subtype),
    baseItem: text(type.baseItem),
  };
}

/** The compendium item an item was made from, if any. */
export function itemSource(doc: unknown): string | undefined {
  return isRecord(doc) ? sourceOf(doc) : undefined;
}

/** What the category lookup needs to know about an item. */
export function categoryItemOf(doc: unknown): CategoryItem | undefined {
  if (!isRecord(doc) || !isRecord(doc.system)) return undefined;
  const system = doc.system;
  const type = isRecord(system.type) ? text(system.type.value) : "";
  const source = sourceOf(doc);
  return {
    uuid: text(doc.uuid),
    name: text(doc.name),
    type: text(doc.type),
    subtype: type,
    ...(source ? { sourceUuid: source } : {}),
  };
}

/**
 * A dnd5e item as the crafting limits see it. Undefined for anything
 * that isn't an item document with system data.
 */
export function candidateFrom(
  doc: unknown,
  categoryOf: (item: CategoryItem) => MagicCategory | undefined,
): CraftCandidate | undefined {
  const info = categoryItemOf(doc);
  if (!info || !isRecord(doc) || !isRecord(doc.system)) return undefined;
  const system = doc.system;
  const rarity = text(system.rarity);
  const isMagic = isMagicDoc(doc);
  const level = spellLevel(doc);
  const isScroll = info.type === "consumable" && info.subtype === "scroll";
  const category = isMagic ? categoryOf(info) : undefined;
  return {
    name: info.name,
    isMagic,
    rarity,
    castsSpells:
      !isScroll &&
      activitiesOf(system).some((a) => isRecord(a) && a.type === "cast"),
    ...(category ? { category } : {}),
    ...(isScroll ? { scroll: { level: level ?? 0 } } : {}),
  };
}
