import type { CharmKey } from "./rest-item-flag.ts";
import { FACILITY_CHARMS, type FacilityCharm } from "./rest-rooms.ts";
import { SECONDS_PER_DAY } from "./time.ts";

/**
 * Charms and Theater dice (docs/PLAN.md 8.6, M6 part 3), mechanics only.
 * A facility charm comes after a long rest at the bastion, lasts 7 days or
 * until used, and isn't given again while held; the Observatory's gifts
 * last until used. The built-in items cast dnd5e's own SRD spells (same
 * ids as the Player's Handbook's) or copy dnd5e's SRD potions.
 */
export { FACILITY_CHARMS, type FacilityCharm };
export {
  CHARM_KEYS,
  isCharmKey,
  isExpired,
  readRestItemFlag,
  type CharmKey,
  type RestItemFlag,
} from "./rest-item-flag.ts";

export const CHARM_DAYS = 7;

export type CharmSpec =
  | {
      readonly kind: "cast";
      /** The spell's id in dnd5e's `spells24`. */
      readonly spellId: string;
      readonly uses: number;
      /** Cast without Material components. */
      readonly noMaterial: boolean;
      /** How long it lasts; null until used. */
      readonly days: number | null;
    }
  | {
      readonly kind: "potion";
      /** The potion's id in dnd5e's `equipment24`. */
      readonly potionId: string;
      readonly uses: number;
    };

const facilityCharm = (spellId: string, noMaterial = false): CharmSpec => ({
  kind: "cast",
  spellId,
  uses: 1,
  noMaterial,
  days: CHARM_DAYS,
});

export const CHARM_SPECS: Readonly<Record<CharmKey, CharmSpec>> = Object.freeze(
  {
    arcaneStudy: facilityCharm("phbsplIdentify00", true),
    sanctuary: facilityCharm("phbsplHealingWor"),
    reliquary: facilityCharm("phbsplGreaterRes", true),
    sanctum: facilityCharm("phbsplHeal000000"),
    observatory: facilityCharm("phbsplContactOth"),
    darkvision: {
      kind: "cast",
      spellId: "phbsplDarkvision",
      uses: 3,
      noMaterial: false,
      days: null,
    },
    heroism: { kind: "potion", potionId: "dmgPotionOfHeroi", uses: 1 },
    vitality: { kind: "potion", potionId: "dmgPotionOfVital", uses: 1 },
  },
);

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === "string" && (list as readonly string[]).includes(value);

export const isFacilityCharm = oneOf(FACILITY_CHARMS);

/** The charm a facility subtype gives after a long rest, if any. */
export function facilityCharmOf(subtype: string): FacilityCharm | undefined {
  return isFacilityCharm(subtype) ? subtype : undefined;
}

/** World time when a charm given now ends; null for one that doesn't. */
export function charmExpiry(key: CharmKey, now: number): number | null {
  const spec = CHARM_SPECS[key];
  return spec.kind === "cast" && spec.days !== null
    ? now + spec.days * SECONDS_PER_DAY
    : null;
}

/** dnd5e's item uses, as stored: spent once every use is gone. */
export function isSpent(
  uses: { readonly max?: unknown; readonly spent?: unknown } | undefined,
): boolean {
  const max = Number(uses?.max);
  const spent = Number(uses?.spent);
  if (uses?.max === "" || uses?.max === null || !Number.isFinite(max))
    return false;
  return max > 0 && Number.isFinite(spent) && spent >= max;
}
