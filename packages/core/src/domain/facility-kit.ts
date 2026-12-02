/**
 * The facilities the module can make for a world without the DMG module
 * (docs/PLAN.md 8.12): one row per facility dnd5e lists, with the rules'
 * mechanics only (level, order, size, slots, trade), no rules text, and
 * a picture from Foundry's core icons, which may be used inside Foundry.
 */

export type FacilityKind = "special" | "basic";

export type FacilitySize = "cramped" | "roomy" | "vast";

export interface FacilityTrade {
  /** The most goods it can hold, in gp. */
  readonly stock?: number;
  /** The most animals it can keep. */
  readonly creatures?: number;
  /** Its sale premium, in percent. */
  readonly profit: number;
}

export interface FacilityKitRow {
  /** dnd5e's subtype key: `smithy`, `warRoom`. */
  readonly subtype: string;
  readonly kind: FacilityKind;
  /** The level a character needs to choose it. */
  readonly level: number;
  /** dnd5e's order key; empty for a basic facility. */
  readonly order: string;
  readonly size: FacilitySize;
  /** 0 for a basic facility. */
  readonly hirelings: number;
  readonly defenders?: number;
  readonly enlargeable?: true;
  readonly trade?: FacilityTrade;
  /** A path under Foundry's own `icons/`. */
  readonly icon: string;
}

type Extra = Pick<FacilityKitRow, "defenders" | "enlargeable" | "trade">;

const special = (
  subtype: string,
  level: number,
  order: string,
  size: FacilitySize,
  hirelings: number,
  icon: string,
  extra: Extra = {},
): FacilityKitRow =>
  Object.freeze({
    subtype,
    kind: "special",
    level,
    order,
    size,
    hirelings,
    icon,
    ...extra,
  });

const basic = (subtype: string, icon: string): FacilityKitRow =>
  Object.freeze({
    subtype,
    kind: "basic",
    level: 5,
    order: "",
    size: "cramped",
    hirelings: 0,
    icon,
  });

const SET = "icons/environment/settlement/";
const BOOKS = "icons/sundries/books/";
const HOLY = "icons/magic/holy/";

export const FACILITY_KIT: readonly FacilityKitRow[] = Object.freeze([
  special(
    "arcaneStudy",
    5,
    "craft",
    "roomy",
    1,
    "icons/skills/trades/academics-book-study-runes.webp",
  ),
  special(
    "armory",
    5,
    "trade",
    "roomy",
    1,
    "icons/skills/melee/sword-shield-stylized-white.webp",
  ),
  special("barrack", 5, "recruit", "roomy", 1, `${SET}watchtower-stone.webp`, {
    defenders: 12,
    enlargeable: true,
  }),
  special("garden", 5, "harvest", "roomy", 1, `${SET}gazebo.webp`),
  special("library", 5, "research", "roomy", 1, `${BOOKS}book-worn-blue.webp`),
  special("sanctuary", 5, "craft", "roomy", 1, `${SET}church.webp`),
  special("smithy", 5, "craft", "roomy", 2, `${SET}blacksmith.webp`),
  special("storehouse", 5, "trade", "roomy", 1, `${SET}warehouse-crates.webp`, {
    trade: { stock: 500, profit: 10 },
  }),
  special(
    "workshop",
    5,
    "craft",
    "roomy",
    3,
    `${SET}pottery-shop-shed-red.webp`,
    {
      enlargeable: true,
    },
  ),
  special(
    "gamingHall",
    9,
    "trade",
    "vast",
    4,
    "icons/skills/trades/gaming-gambling-dice-gray.webp",
  ),
  special(
    "greenhouse",
    9,
    "harvest",
    "roomy",
    1,
    "icons/consumables/plants/herb-tied-bundle-green.webp",
  ),
  special(
    "laboratory",
    9,
    "craft",
    "roomy",
    1,
    "icons/tools/laboratory/alembic-glass-ball-blue.webp",
  ),
  special("sacristy", 9, "craft", "roomy", 1, `${SET}temple-night.webp`),
  special(
    "scriptorium",
    9,
    "craft",
    "roomy",
    1,
    "icons/sundries/documents/document-letter-formal-tan.webp",
  ),
  special("stable", 9, "trade", "roomy", 1, `${SET}stable.webp`, {
    enlargeable: true,
    trade: { creatures: 3, profit: 20 },
  }),
  special(
    "teleportationCircle",
    9,
    "recruit",
    "roomy",
    1,
    "icons/environment/wilderness/portal.webp",
  ),
  special(
    "theater",
    9,
    "empower",
    "vast",
    4,
    "icons/sundries/misc/admission-ticket-white.webp",
  ),
  special("trainingArea", 9, "empower", "vast", 4, `${SET}target-dummy.webp`),
  special(
    "trophyRoom",
    9,
    "research",
    "roomy",
    1,
    "icons/creatures/mammals/deer-antlers-green.webp",
  ),
  special("archive", 13, "research", "roomy", 1, `${BOOKS}book-stack.webp`, {
    enlargeable: true,
  }),
  special(
    "meditationChamber",
    13,
    "empower",
    "cramped",
    1,
    `${HOLY}meditation-chi-focus-blue.webp`,
  ),
  special(
    "menagerie",
    13,
    "recruit",
    "vast",
    2,
    "icons/sundries/misc/cage-bird.webp",
    { defenders: 4 },
  ),
  special(
    "observatory",
    13,
    "empower",
    "roomy",
    1,
    "icons/tools/navigation/spyglass-telescope-brass.webp",
  ),
  special("pub", 13, "research", "roomy", 1, `${SET}tavern.webp`, {
    enlargeable: true,
  }),
  special(
    "reliquary",
    13,
    "harvest",
    "cramped",
    1,
    `${HOLY}chalice-glowing-gold.webp`,
  ),
  special(
    "demiplane",
    17,
    "empower",
    "vast",
    1,
    "icons/environment/cosmos/planet-moon-blue.webp",
  ),
  special("guildhall", 17, "recruit", "vast", 1, `${SET}city-hall.webp`),
  special(
    "sanctum",
    17,
    "empower",
    "roomy",
    4,
    `${HOLY}prayer-hands-glowing-yellow.webp`,
  ),
  special(
    "warRoom",
    17,
    "recruit",
    "vast",
    10,
    "icons/tools/navigation/map-marked-red.webp",
  ),
  basic("bedroom", "icons/sundries/lights/candle-pillar-lit-yellow.webp"),
  basic(
    "diningRoom",
    "icons/containers/kitchenware/goblet-handled-wood-brown.webp",
  ),
  basic("parlor", `${SET}house-manor.webp`),
  basic("courtyard", `${SET}well.webp`),
  basic("kitchen", "icons/consumables/food/pot-soup-white.webp"),
  basic("storage", "icons/containers/chest/chest-reinforced-steel-brown.webp"),
]);
