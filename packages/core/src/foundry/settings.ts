import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import type { DeliveryTarget } from "../domain/completion.ts";
import {
  readCraftAllowed,
  type CraftAllowed,
} from "../domain/craft-allowed.ts";
import type { PaymentTiming } from "../domain/payment.ts";
import type { OverlayVisibility } from "./rooms.ts";
import { SETUP_DONE_SETTING } from "./setup-setting.ts";

export interface ModuleSettings {
  readonly paymentTiming: PaymentTiming;
  readonly deliveryTarget: DeliveryTarget;
  readonly enforceCaps: boolean;
  /** An undecided turn becomes Maintain when it ends. */
  readonly autoMaintain: boolean;
  /** That automatic Maintain rolls an event. */
  readonly rollOnAutoMaintain: boolean;
  readonly neglect: boolean;
  /** The Bastion Events table's uuid; empty rolls a plain d100. */
  readonly eventTable: string;
  /** Who sees the rooms' labels on the map. */
  readonly overlayVisibility: OverlayVisibility;
  /** New special facilities get hireling actors up to their slots. */
  readonly autoStaff: boolean;
  /** While the owner is away, costs come from the bastion's purse only. */
  readonly awayPaysFromPurse: boolean;
  /** Items no tool list knows that a GM accepted, by room type. */
  readonly craftAllowed: CraftAllowed;
  /** Rooms on the map take their state's preset on their own. */
  readonly applyPresets: boolean;
  /** Events that change the bastion wait for a GM's Apply or Dismiss. */
  readonly confirmEvents: boolean;
  /** Owners may cancel or change orders until a GM locks them. */
  readonly changeOrders: boolean;
}

export const DMG_EVENT_TABLE =
  "Compendium.dnd-dungeon-masters-guide.tables.RollTable.dmgBastionEvents";

export const DEFAULT_SETTINGS: ModuleSettings = Object.freeze({
  paymentTiming: "issue",
  deliveryTarget: "bastion",
  enforceCaps: true,
  autoMaintain: true,
  rollOnAutoMaintain: true,
  neglect: true,
  eventTable: DMG_EVENT_TABLE,
  overlayVisibility: "owners",
  autoStaff: true,
  awayPaysFromPurse: true,
  applyPresets: true,
  confirmEvents: true,
  changeOrders: true,
  craftAllowed: {},
});

const BOOLEAN_SETTINGS = [
  "enforceCaps",
  "autoStaff",
  "autoMaintain",
  "rollOnAutoMaintain",
  "neglect",
  "awayPaysFromPurse",
  "applyPresets",
  "confirmEvents",
  "changeOrders",
] as const;

export interface SettingsStore {
  register(namespace: string, key: string, data: object): void;
  get(namespace: string, key: string): unknown;
}

const T = `${MODULE_ID}.settings`;

/** The hidden world setting of items a GM accepted (M6 part 4). */
export const CRAFT_ALLOWED_SETTING = "craftAllowed";

const CHOICES = {
  paymentTiming: ["issue", "completion", "gm"],
  deliveryTarget: ["bastion", "owner", "chat"],
  overlayVisibility: ["gm", "owners", "all"],
} as const;

function choices(key: keyof typeof CHOICES): Record<string, string> {
  return Object.fromEntries(
    CHOICES[key].map((value) => [value, `${T}.${key}.choices.${value}`]),
  );
}

/** Registers the world settings; called at `init`. */
export function registerSettings(store: SettingsStore): void {
  for (const key of [
    "paymentTiming",
    "deliveryTarget",
    "overlayVisibility",
  ] as const)
    store.register(MODULE_ID, key, {
      name: `${T}.${key}.name`,
      hint: `${T}.${key}.hint`,
      scope: "world",
      config: true,
      type: String,
      choices: choices(key),
      default: DEFAULT_SETTINGS[key],
    });
  registerHidden(store);
  for (const key of BOOLEAN_SETTINGS)
    store.register(MODULE_ID, key, {
      name: `${T}.${key}.name`,
      hint: `${T}.${key}.hint`,
      scope: "world",
      config: true,
      type: Boolean,
      default: DEFAULT_SETTINGS[key],
    });
  store.register(MODULE_ID, "eventTable", {
    name: `${T}.eventTable.name`,
    hint: `${T}.eventTable.hint`,
    scope: "world",
    config: true,
    type: String,
    default: DEFAULT_SETTINGS.eventTable,
  });
  // The Turn Console's setup checklist, finished by a GM (PLAN.md 8.1).
  store.register(MODULE_ID, SETUP_DONE_SETTING, {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });
}

/**
 * Kept out of the settings list; the slot table and charm items have
 * windows of their own.
 */
function registerHidden(store: SettingsStore): void {
  for (const key of [
    "bastionState",
    "categoryOverrides",
    "slotTable",
    "charmItems",
    CRAFT_ALLOWED_SETTING,
  ])
    store.register(MODULE_ID, key, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
    });
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** The current settings; an unknown stored value falls back to the default. */
function readBoolean(
  store: SettingsStore,
  key: (typeof BOOLEAN_SETTINGS)[number],
): boolean {
  const value = store.get(MODULE_ID, key);
  return typeof value === "boolean" ? value : DEFAULT_SETTINGS[key];
}

/** The current settings; an unknown stored value falls back to the default. */
export function readSettings(store: SettingsStore): ModuleSettings {
  const table = store.get(MODULE_ID, "eventTable");
  return {
    paymentTiming: oneOf(
      store.get(MODULE_ID, "paymentTiming"),
      CHOICES.paymentTiming,
      DEFAULT_SETTINGS.paymentTiming,
    ),
    deliveryTarget: oneOf(
      store.get(MODULE_ID, "deliveryTarget"),
      CHOICES.deliveryTarget,
      DEFAULT_SETTINGS.deliveryTarget,
    ),
    enforceCaps: readBoolean(store, "enforceCaps"),
    autoMaintain: readBoolean(store, "autoMaintain"),
    rollOnAutoMaintain: readBoolean(store, "rollOnAutoMaintain"),
    neglect: readBoolean(store, "neglect"),
    autoStaff: readBoolean(store, "autoStaff"),
    awayPaysFromPurse: readBoolean(store, "awayPaysFromPurse"),
    applyPresets: readBoolean(store, "applyPresets"),
    confirmEvents: readBoolean(store, "confirmEvents"),
    changeOrders: readBoolean(store, "changeOrders"),
    craftAllowed: readCraftAllowed(store.get(MODULE_ID, CRAFT_ALLOWED_SETTING)),
    eventTable: typeof table === "string" ? table : DEFAULT_SETTINGS.eventTable,
    overlayVisibility: oneOf(
      store.get(MODULE_ID, "overlayVisibility"),
      CHOICES.overlayVisibility,
      DEFAULT_SETTINGS.overlayVisibility,
    ),
  };
}

const CATEGORIES: readonly MagicCategory[] = [
  "armaments",
  "arcana",
  "implements",
  "relics",
];

/**
 * The GM's magic item categories, keyed by item uuid or lower-case name.
 * Entries with an unknown category are left out.
 */
export function readCategoryOverrides(
  store: SettingsStore,
): Readonly<Record<string, MagicCategory>> {
  const stored = store.get(MODULE_ID, "categoryOverrides");
  if (typeof stored !== "object" || stored === null) return {};
  return Object.fromEntries(
    Object.entries(stored).filter(([, v]) =>
      CATEGORIES.includes(v as MagicCategory),
    ),
  );
}
