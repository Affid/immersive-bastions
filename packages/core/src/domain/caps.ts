/**
 * The 2024 DMG's limits on what a bastion's hirelings may craft
 * (docs/PLAN.md, 5.3). Facilities not listed here have no limits from
 * this module, so a GM's own facilities work as the GM wants.
 */
import { ARTIFICERS_FORGE } from "./room-kind.ts";

export type MagicCategory = "armaments" | "arcana" | "implements" | "relics";

export interface CraftCandidate {
  readonly name: string;
  readonly isMagic: boolean;
  /** dnd5e's rarity key, empty for none. */
  readonly rarity: string;
  /** Whether the item lets its user cast spells from it. */
  readonly castsSpells: boolean;
  /** Resolved by the caller from the DMG tables, the GM's list or a guess. */
  readonly category?: MagicCategory;
  /**
   * For a spell scroll: the spell's level and the class lists it is on,
   * when they can be found (undefined skips the list check).
   */
  readonly scroll?: {
    readonly level: number;
    readonly lists?: readonly string[];
  };
}

export interface CapsContext {
  /** The facility's kind (`room-kind.ts`), e.g. "smithy". */
  readonly facility: string;
  readonly ownerLevel: number;
}

export type CapsFinding =
  | { readonly code: "owner-level"; readonly required: number }
  | { readonly code: "rarity"; readonly allowed: readonly string[] }
  | { readonly code: "category"; readonly required: MagicCategory }
  | { readonly code: "category-unknown"; readonly required: MagicCategory }
  | { readonly code: "owner-crafts" }
  | { readonly code: "scroll-level"; readonly allowed: number }
  | { readonly code: "scroll-list"; readonly allowed: readonly string[] }
  | { readonly code: "scroll-only" }
  | { readonly code: "no-magic" }
  | { readonly code: "magic-only" };

const MAGIC_CATEGORY: Readonly<Record<string, MagicCategory>> = {
  smithy: "armaments",
  workshop: "implements",
  arcaneStudy: "arcana",
  sacristy: "relics",
};

/** Craft rooms whose options hold no magic items (M6 part 4). */
const NO_MAGIC: ReadonlySet<string> = new Set(["laboratory", "sanctuary"]);

const ALLOWED_RARITIES: readonly string[] = ["common", "uncommon"];

const MAGIC_ITEM_LEVEL = 9;
const SCROLL_MAX_LEVEL = 3;
const SCROLL_LISTS: readonly string[] = ["cleric", "wizard"];

export function facilityCategory(subtype: string): MagicCategory | undefined {
  return MAGIC_CATEGORY[subtype];
}

function magicItemFindings(
  item: CraftCandidate,
  required: MagicCategory,
  ownerLevel: number,
): readonly CapsFinding[] {
  const findings: CapsFinding[] = [];
  if (ownerLevel < MAGIC_ITEM_LEVEL)
    findings.push({ code: "owner-level", required: MAGIC_ITEM_LEVEL });
  if (!ALLOWED_RARITIES.includes(item.rarity))
    findings.push({ code: "rarity", allowed: ALLOWED_RARITIES });
  if (item.category === undefined)
    findings.push({ code: "category-unknown", required });
  else if (item.category !== required)
    findings.push({ code: "category", required });
  if (item.castsSpells) findings.push({ code: "owner-crafts" });
  return findings;
}

function scrollFindings(item: CraftCandidate): readonly CapsFinding[] {
  if (!item.scroll) return item.isMagic ? [{ code: "scroll-only" }] : [];
  const findings: CapsFinding[] = [];
  if (item.scroll.level > SCROLL_MAX_LEVEL)
    findings.push({ code: "scroll-level", allowed: SCROLL_MAX_LEVEL });
  const { lists } = item.scroll;
  if (lists && !lists.some((list) => SCROLL_LISTS.includes(list)))
    findings.push({ code: "scroll-list", allowed: SCROLL_LISTS });
  return findings;
}

/**
 * What stands against crafting `item` in the facility. "owner-crafts"
 * is a reminder rather than a refusal; every other finding refuses.
 */
export function checkCraftCaps(
  item: CraftCandidate,
  context: CapsContext,
): readonly CapsFinding[] {
  if (context.facility === "scriptorium") return scrollFindings(item);
  // Forge of the Artificer's room (8.13): any Common or Uncommon magic
  // item; its magewrights have the tools and the spells, no level asked.
  if (context.facility === ARTIFICERS_FORGE) {
    if (!item.isMagic) return [{ code: "magic-only" }];
    return ALLOWED_RARITIES.includes(item.rarity)
      ? []
      : [{ code: "rarity", allowed: ALLOWED_RARITIES }];
  }
  if (item.isMagic && NO_MAGIC.has(context.facility))
    return [{ code: "no-magic" }];
  const required = facilityCategory(context.facility);
  if (required === undefined || !item.isMagic) return [];
  return magicItemFindings(item, required, context.ownerLevel);
}

/** Whether the findings refuse the order (reminders don't). */
export function refuses(findings: readonly CapsFinding[]): boolean {
  return findings.some((f) => f.code !== "owner-crafts");
}
