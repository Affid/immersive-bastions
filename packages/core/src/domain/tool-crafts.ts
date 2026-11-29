/**
 * What each tool can craft (docs/PLAN.md 8.5, M6 part 4), as SRD 5.2.1
 * lists it (CC-BY-4.0, credited in the README): mechanics only, item
 * identifiers and kinds. Keyed by dnd5e's tool keys
 * (`CONFIG.DND5E.tools`). Magic items never come here; they follow the
 * category rules in caps.ts.
 */
export const WORKSHOP_TOOLS = [
  "carpenter",
  "cobbler",
  "glassblower",
  "jeweler",
  "leatherworker",
  "mason",
  "painter",
  "potter",
  "tinker",
  "weaver",
  "woodcarver",
] as const;
export type WorkshopTool = (typeof WORKSHOP_TOOLS)[number];

export type FocusKind = "arcane" | "druidic" | "holy";

/** An ordinary item, as the tool lists see it. */
export interface CraftItem {
  /** dnd5e's `system.identifier`. */
  readonly identifier: string;
  /** The document type: weapon, equipment, consumable, loot... */
  readonly type: string;
  /** `system.type.value`: simpleM, medium, ammo, gear... */
  readonly kind: string;
  /** `system.type.subtype`: the ammunition's kind. */
  readonly subtype: string;
  /** `system.type.baseItem` of a weapon or armour. */
  readonly baseItem: string;
  /** A focus kind the caller found by uuid (`CONFIG.DND5E.focusTypes`). */
  readonly focus?: FocusKind;
}

interface ToolList {
  readonly ids?: readonly string[];
  /** Weapon and armour base items. */
  readonly bases?: readonly string[];
  /** Ammunition kinds. */
  readonly ammo?: readonly string[];
  readonly foci?: readonly FocusKind[];
  /** Melee weapons, but the wooden ones and the whip. */
  readonly melee?: boolean;
  /** Ranged weapons, but firearms and the sling. */
  readonly ranged?: boolean;
  /** Medium (but Hide) and Heavy armour. */
  readonly armor?: boolean;
}

const TOOL_LISTS = {
  alchemist: {
    ids: [
      "acid",
      "alchemists-fire",
      "component-pouch",
      "oil",
      "paper",
      "perfume",
    ],
  },
  brewer: { ids: ["antitoxin"] },
  calligrapher: { ids: ["ink"] },
  carpenter: {
    bases: ["club", "greatclub", "quarterstaff"],
    ids: ["barrel", "chest", "ladder", "pole", "ram-portable", "torch"],
  },
  cartographer: { ids: ["map"] },
  cobbler: { ids: ["climbers-kit"] },
  cook: { ids: ["rations"] },
  disg: { ids: ["costume"] },
  glassblower: {
    ids: ["bottle-glass", "magnifying-glass", "spyglass", "vial"],
  },
  herb: { ids: ["antitoxin", "candle", "healers-kit"] },
  jeweler: { foci: ["arcane", "holy"] },
  leatherworker: {
    bases: ["sling", "whip", "hide", "leather", "studded"],
    ids: [
      "backpack",
      "case-crossbow-bolt",
      "case-map-or-scroll",
      "parchment",
      "pouch",
      "quiver",
      "waterskin",
    ],
  },
  mason: { ids: ["block-and-tackle"] },
  painter: { foci: ["druidic", "holy"] },
  pois: { ids: ["poison-basic"] },
  potter: { ids: ["jug", "lamp"] },
  smith: {
    melee: true,
    armor: true,
    ammo: ["firearmBullet", "slingBullet"],
    ids: [
      "ball-bearings",
      "bucket",
      "caltrops",
      "chain",
      "crowbar",
      "grappling-hook",
      "pot-iron",
      "spikes-iron",
    ],
  },
  tinker: {
    bases: ["musket", "pistol"],
    ids: [
      "bell",
      "lantern-bullseye",
      "flask",
      "lantern-hooded",
      "hunting-trap",
      "lock",
      "manacles",
      "mirror",
      "shovel",
      "signal-whistle",
      "tinderbox",
    ],
  },
  weaver: {
    bases: ["padded"],
    ids: [
      "basket",
      "bedroll",
      "blanket",
      "clothes-fine",
      "net",
      "robe",
      "rope",
      "sack",
      "string",
      "tent",
      "clothes-travelers",
    ],
  },
  woodcarver: {
    bases: ["club", "greatclub", "quarterstaff"],
    ranged: true,
    ammo: ["arrow", "crossbowBolt", "blowgunNeedle"],
    foci: ["arcane", "druidic"],
    ids: ["ink-pen"],
  },
} as const satisfies Record<string, ToolList>;

export type ToolKey = keyof typeof TOOL_LISTS;
export const TOOL_KEYS = Object.keys(TOOL_LISTS) as readonly ToolKey[];

/** The legacy `dnd5e.items` pack's identifiers, to dnd5e's current ones. */
const ALIASES: ReadonlyMap<string, string> = new Map([
  ["acid-vial", "acid"],
  ["basic-poison", "poison-basic"],
  ["bullseye-lantern", "lantern-bullseye"],
  ["chain-10-feet", "chain"],
  ["crossbow-bolt-case", "case-crossbow-bolt"],
  ["fine-clothes", "clothes-fine"],
  ["glass-bottle", "bottle-glass"],
  ["hooded-lantern", "lantern-hooded"],
  ["iron-pot", "pot-iron"],
  ["ladder-10-foot", "ladder"],
  ["map-or-scroll-case", "case-map-or-scroll"],
  ["portable-ram", "ram-portable"],
  ["travelers-clothes", "clothes-travelers"],
]);

const FOCUS_IDS: ReadonlyMap<string, FocusKind> = new Map([
  ["arcane-focus-varies", "arcane"],
  ["crystal", "arcane"],
  ["orb", "arcane"],
  ["rod", "arcane"],
  ["staff", "arcane"],
  ["wand", "arcane"],
  ["druidic-focus-varies", "druidic"],
  ["sprig-of-mistletoe", "druidic"],
  ["wooden-staff", "druidic"],
  ["yew-wand", "druidic"],
  ["holy-symbol-varies", "holy"],
  ["amulet", "holy"],
  ["emblem", "holy"],
  ["reliquary", "holy"],
]);

const MELEE = new Set(["simpleM", "martialM"]);
const RANGED = new Set(["simpleR", "martialR"]);
const MELEE_EXCEPT = new Set(["club", "greatclub", "quarterstaff", "whip"]);
const RANGED_EXCEPT = new Set(["pistol", "musket", "sling"]);
const ARMOR = new Set(["light", "medium", "heavy"]);

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === "string" && (list as readonly string[]).includes(value);

export const isWorkshopTool = oneOf(WORKSHOP_TOOLS);
export const isToolKey = oneOf(TOOL_KEYS);

export function canonicalId(identifier: string): string {
  return ALIASES.get(identifier) ?? identifier;
}

export function focusOf(item: CraftItem): FocusKind | undefined {
  return item.focus ?? FOCUS_IDS.get(canonicalId(item.identifier));
}

const isArmor = (item: CraftItem): boolean =>
  item.type === "equipment" && ARMOR.has(item.kind);

function byBase(list: ToolList, item: CraftItem): boolean {
  if (!item.baseItem || !list.bases?.includes(item.baseItem)) return false;
  return item.type === "weapon" || isArmor(item);
}

function byKind(list: ToolList, item: CraftItem): boolean {
  if (item.type === "weapon") {
    if (list.melee && MELEE.has(item.kind))
      return !MELEE_EXCEPT.has(item.baseItem);
    if (list.ranged && RANGED.has(item.kind))
      return !RANGED_EXCEPT.has(item.baseItem);
    return false;
  }
  if (list.armor && isArmor(item))
    return (
      item.kind === "heavy" ||
      (item.kind === "medium" && item.baseItem !== "hide")
    );
  return false;
}

function byAmmo(list: ToolList, item: CraftItem): boolean {
  return (
    item.type === "consumable" &&
    item.kind === "ammo" &&
    (list.ammo?.includes(item.subtype) ?? false)
  );
}

function byFocus(list: ToolList, item: CraftItem): boolean {
  const focus = focusOf(item);
  return focus !== undefined && (list.foci?.includes(focus) ?? false);
}

/** Whether the tool's craft list holds the item. */
export function toolMakes(tool: ToolKey, item: CraftItem): boolean {
  const list: ToolList = TOOL_LISTS[tool];
  const id = canonicalId(item.identifier);
  return (
    (id !== "" && (list.ids?.includes(id) ?? false)) ||
    byBase(list, item) ||
    byKind(list, item) ||
    byAmmo(list, item) ||
    byFocus(list, item)
  );
}

/** Every tool whose list holds the item, in the lists' order. */
export function toolsMaking(item: CraftItem): readonly ToolKey[] {
  return TOOL_KEYS.filter((tool) => toolMakes(tool, item));
}
