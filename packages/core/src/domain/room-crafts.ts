/**
 * What each crafting and harvesting room may make (docs/PLAN.md 8.5, 8.6,
 * M6 part 4): the tools' lists for ordinary items, the rooms' own
 * recipes at their own price and days, and the harvests in the rules'
 * numbers. Mechanics only: identifiers, numbers and dnd5e's items to show.
 * Rooms not listed here keep no limits, so a GM's own rooms work as the
 * GM wants.
 */
import type { GardenType } from "./modes.ts";
import {
  canonicalId,
  focusOf,
  toolMakes,
  toolsMaking,
  type CraftItem,
  type FocusKind,
  type ToolKey,
  type WorkshopTool,
} from "./tool-crafts.ts";

export const WORKSHOP = "workshop";
export const GARDEN = "garden";
export const GREENHOUSE = "greenhouse";

/** Days of every fixed recipe and harvest. */
export const RECIPE_DAYS = 7;

/** A room's own item, at its own price and days. */
export interface Recipe {
  /** Gold, or half the item's price (dnd5e's craft cost of a mundane item). */
  readonly gold: number | "half-price";
  readonly days: number;
}

interface RecipeEntry {
  readonly ids?: readonly string[];
  readonly foci?: readonly FocusKind[];
  readonly gold: Recipe["gold"];
  /** dnd5e's items, to show on the room's card. */
  readonly shows: readonly string[];
}

const EQ = "Compendium.dnd5e.equipment24.Item.";

const RECIPES: Readonly<Record<string, readonly RecipeEntry[]>> = {
  laboratory: [
    {
      ids: ["burnt-othur-fumes", "essence-of-ether", "torpor"],
      gold: "half-price",
      shows: [
        `${EQ}dmgBurntOthurFum`,
        `${EQ}dmgEssenceOfEthe`,
        `${EQ}dmgTorpor0000000`,
      ],
    },
  ],
  arcaneStudy: [
    { foci: ["arcane"], gold: 0, shows: [`${EQ}phbagArcaneFocus`] },
    { ids: ["book"], gold: 10, shows: [`${EQ}phbagBook0000000`] },
  ],
  sanctuary: [
    {
      ids: ["wooden-staff", "druidic-focus-varies"],
      gold: 0,
      shows: [`${EQ}phbdfcWoodenstaf`],
    },
    { foci: ["holy"], gold: 0, shows: [`${EQ}phbagHolySymbolV`] },
  ],
  sacristy: [
    { ids: ["holy-water"], gold: 0, shows: [`${EQ}phbagHolyWater00`] },
  ],
};

const FIXED_TOOLS: Readonly<Record<string, readonly ToolKey[]>> = {
  smithy: ["smith"],
  laboratory: ["alchemist"],
};

const own = <T>(record: Readonly<Record<string, T>>, key: string) =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/** Whether the room's ordinary crafts follow lists. */
export function listsCrafts(subtype: string): boolean {
  return (
    subtype === WORKSHOP ||
    own(FIXED_TOOLS, subtype) !== undefined ||
    own(RECIPES, subtype) !== undefined
  );
}

export interface CraftRoom {
  readonly subtype: string;
  readonly workshopTools: readonly WorkshopTool[];
  /** The GM remembered this item for rooms of this type. */
  readonly remembered: boolean;
}

export type CraftVerdict =
  | { readonly kind: "ok"; readonly recipe?: Recipe }
  /** A Workshop with no tools picked. */
  | { readonly kind: "no-tools" }
  /** Another tool or room makes it. */
  | {
      readonly kind: "elsewhere";
      readonly tools: readonly ToolKey[];
      readonly rooms: readonly string[];
    }
  /** No list knows it: the GM decides. */
  | { readonly kind: "unlisted" };

/** The tools whose lists the room crafts from. */
export function roomTools(room: CraftRoom): readonly ToolKey[] {
  if (room.subtype === WORKSHOP) return room.workshopTools;
  return own(FIXED_TOOLS, room.subtype) ?? [];
}

/** The room's recipes, to show on its card. */
export function roomRecipes(subtype: string): readonly RecipeEntry[] {
  return own(RECIPES, subtype) ?? [];
}

function entryHolds(entry: RecipeEntry, item: CraftItem): boolean {
  const focus = focusOf(item);
  return (
    (entry.ids?.includes(canonicalId(item.identifier)) ?? false) ||
    (focus !== undefined && (entry.foci?.includes(focus) ?? false))
  );
}

function recipeFor(subtype: string, item: CraftItem): Recipe | undefined {
  const entry = roomRecipes(subtype).find((e) => entryHolds(e, item));
  return entry ? { gold: entry.gold, days: RECIPE_DAYS } : undefined;
}

/** Rooms whose recipes or harvests give the item. */
function roomsMaking(item: CraftItem): readonly string[] {
  const id = canonicalId(item.identifier);
  const recipes = Object.keys(RECIPES).filter((subtype) =>
    roomRecipes(subtype).some((e) => entryHolds(e, item)),
  );
  const gardens = Object.values(GARDEN_YIELDS).some((ys) =>
    ys.some((y) => y.id === id),
  );
  const greenhouse = GREENHOUSE_YIELDS.some((y) => y.id === id);
  return [
    ...recipes,
    ...(gardens ? [GARDEN] : []),
    ...(greenhouse ? [GREENHOUSE] : []),
  ];
}

const OK: CraftVerdict = Object.freeze({ kind: "ok" });

/** Whether the room may craft the ordinary item, and at what price. */
export function checkRoomCraft(item: CraftItem, room: CraftRoom): CraftVerdict {
  if (!listsCrafts(room.subtype)) return OK;
  const recipe = recipeFor(room.subtype, item);
  if (recipe) return { kind: "ok", recipe };
  if (room.remembered) return OK;
  const tools = roomTools(room);
  if (room.subtype === WORKSHOP && tools.length === 0)
    return { kind: "no-tools" };
  if (tools.some((tool) => toolMakes(tool, item))) return OK;
  const makers = toolsMaking(item);
  const rooms = roomsMaking(item);
  if (makers.length === 0 && rooms.length === 0) return { kind: "unlisted" };
  return { kind: "elsewhere", tools: makers, rooms };
}

export interface HarvestYield {
  readonly id: string;
  readonly quantity: number;
  /** dnd5e's item, to show on the room's card. */
  readonly uuid: string;
}

const crop = (id: string, quantity: number, item: string): HarvestYield => ({
  id,
  quantity,
  uuid: `${EQ}${item}`,
});

const GARDEN_YIELDS: Readonly<Record<GardenType, readonly HarvestYield[]>> = {
  decorative: [
    crop("perfume", 10, "phbagPerfume0000"),
    crop("candle", 10, "phbagCandle00000"),
  ],
  food: [crop("rations", 100, "phbagRations0000")],
  herb: [
    crop("healers-kit", 10, "phbagHealersKit0"),
    crop("potion-of-healing", 1, "dmgPotionOfHeali"),
  ],
  poison: [
    crop("antitoxin", 2, "phbagAntitoxin00"),
    crop("poison-basic", 1, "phbagPoisonBasic"),
  ],
};

const GREENHOUSE_YIELDS: readonly HarvestYield[] = [
  crop("greater-potion-of-healing", 1, "dmgGreaterPotion"),
  crop("assassins-blood", 1, "dmgAssassinsBloo"),
  crop("malice", 1, "dmgMalice0000000"),
  crop("pale-tincture", 1, "dmgPaleTincture0"),
  crop("truth-serum", 1, "dmgTruthSerum000"),
];

export interface HarvestRoom {
  readonly subtype: string;
  readonly gardenTypes: readonly GardenType[];
}

/** Sums the yields of the same item (a Vast Garden of one type twice). */
function merged(yields: readonly HarvestYield[]): readonly HarvestYield[] {
  const byId = new Map<string, HarvestYield>();
  for (const y of yields) {
    const seen = byId.get(y.id);
    byId.set(
      y.id,
      seen ? { ...seen, quantity: seen.quantity + y.quantity } : y,
    );
  }
  return [...byId.values()];
}

/** What the room harvests, in the rules' numbers; empty with no list. */
export function harvestYields(room: HarvestRoom): readonly HarvestYield[] {
  if (room.subtype === GREENHOUSE) return GREENHOUSE_YIELDS;
  if (room.subtype !== GARDEN) return [];
  return merged(room.gardenTypes.flatMap((type) => GARDEN_YIELDS[type]));
}

export type HarvestVerdict =
  /** The rules' number, when the room has a list. */
  | { readonly kind: "ok"; readonly quantity?: number }
  /** A Garden with no type picked. */
  | { readonly kind: "no-type" }
  | { readonly kind: "not-harvest" };

/** Whether the room harvests the item, and how many. */
export function checkHarvest(
  identifier: string,
  room: HarvestRoom,
): HarvestVerdict {
  if (room.subtype === GARDEN && room.gardenTypes.length === 0)
    return { kind: "no-type" };
  if (room.subtype !== GARDEN && room.subtype !== GREENHOUSE)
    return { kind: "ok" };
  const id = canonicalId(identifier);
  const found = harvestYields(room).find((y) => y.id === id);
  return found
    ? { kind: "ok", quantity: found.quantity }
    : { kind: "not-harvest" };
}
