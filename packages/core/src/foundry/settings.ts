import { MODULE_ID } from "../constants.ts";
import type { MagicCategory } from "../domain/caps.ts";
import type { DeliveryTarget } from "../domain/completion.ts";
import type { PaymentTiming } from "../domain/payment.ts";

export interface ModuleSettings {
  readonly paymentTiming: PaymentTiming;
  readonly deliveryTarget: DeliveryTarget;
  readonly enforceCaps: boolean;
}

export const DEFAULT_SETTINGS: ModuleSettings = Object.freeze({
  paymentTiming: "issue",
  deliveryTarget: "bastion",
  enforceCaps: true,
});

export interface SettingsStore {
  register(namespace: string, key: string, data: object): void;
  get(namespace: string, key: string): unknown;
}

const T = `${MODULE_ID}.settings`;

const CHOICES = {
  paymentTiming: ["issue", "completion", "gm"],
  deliveryTarget: ["bastion", "owner", "chat"],
} as const;

function choices(key: keyof typeof CHOICES): Record<string, string> {
  return Object.fromEntries(
    CHOICES[key].map((value) => [value, `${T}.${key}.choices.${value}`]),
  );
}

/** Registers the world settings; called at `init`. */
export function registerSettings(store: SettingsStore): void {
  for (const key of ["paymentTiming", "deliveryTarget"] as const)
    store.register(MODULE_ID, key, {
      name: `${T}.${key}.name`,
      hint: `${T}.${key}.hint`,
      scope: "world",
      config: true,
      type: String,
      choices: choices(key),
      default: DEFAULT_SETTINGS[key],
    });
  store.register(MODULE_ID, "categoryOverrides", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
  });
  store.register(MODULE_ID, "enforceCaps", {
    name: `${T}.enforceCaps.name`,
    hint: `${T}.enforceCaps.hint`,
    scope: "world",
    config: true,
    type: Boolean,
    default: DEFAULT_SETTINGS.enforceCaps,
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
export function readSettings(store: SettingsStore): ModuleSettings {
  const enforce = store.get(MODULE_ID, "enforceCaps");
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
    enforceCaps:
      typeof enforce === "boolean" ? enforce : DEFAULT_SETTINGS.enforceCaps,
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
