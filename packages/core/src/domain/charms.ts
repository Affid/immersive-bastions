import type { EffectChange } from "./benefits.ts";
import type { CharmKey } from "./rest-item-flag.ts";
import { FACILITY_CHARMS, type FacilityCharm } from "./rest-rooms.ts";
import { SECONDS_PER_DAY } from "./time.ts";

/**
 * Charms and Theater dice (docs/PLAN.md 8.6, M6 part 3), mechanics only.
 * A facility charm comes after a long rest at the bastion, lasts 7 days or
 * until used, and isn't given again while held; the Observatory's gifts
 * last until used. The built-in items cast dnd5e's own SRD spells (same
 * ids as the Player's Handbook's) or copy dnd5e's SRD potions. The
 * Manifest Zone's charms last until used, the Museum's 7 days or until
 * used (docs/PLAN-KHORVAIRE-ROOMS.md 2.3 and 6.1): some cast at a set
 * level, some give an effect while held or a timed one when spent, the
 * rest only say what they do and spend their one use.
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

export type Component = "vocal" | "somatic" | "material";
export type Activation = "action" | "bonus" | "special";

/** Common to the module's own charms: when it ends, its effect while held. */
interface CharmBase {
  /** How long it lasts; null until used. */
  readonly days: number | null;
  /** Changes on the holder while the charm is held. */
  readonly held?: readonly EffectChange[];
}

export type CharmSpec =
  | (CharmBase & {
      readonly kind: "cast";
      /** The spell's id in dnd5e's `spells24`. */
      readonly spellId: string;
      readonly uses: number;
      /** The components it is cast without. */
      readonly free: readonly Component[];
      /** The slot level it is cast at; the spell's own when absent. */
      readonly level?: number;
    })
  | {
      readonly kind: "potion";
      /** The potion's id in dnd5e's `equipment24`. */
      readonly potionId: string;
      readonly uses: number;
    }
  | (CharmBase & {
      /** Spent for an effect on the holder that lasts a while. */
      readonly kind: "timed";
      readonly activation: Activation;
      readonly duration: {
        readonly value: number;
        readonly units: "minutes" | "hours";
      };
      readonly changes: readonly EffectChange[];
    })
  | (CharmBase & {
      /** Says what it does; spending it uses its one use. */
      readonly kind: "note";
      readonly activation: Activation;
    });

const facilityCharm = (spellId: string, noMaterial = false): CharmSpec => ({
  kind: "cast",
  spellId,
  uses: 1,
  free: noMaterial ? ["material"] : [],
  days: CHARM_DAYS,
});

const UNTIL_USED: CharmSpec = {
  kind: "note",
  activation: "special",
  days: null,
};

const change = (
  key: string,
  type: EffectChange["type"],
  value: string | number,
): EffectChange => ({ key, type, value });

const knows = (...languages: readonly string[]): readonly EffectChange[] =>
  languages.map((l) => change("system.traits.languages.value", "add", l));

/** A charm's casting needs no slot and no components (the DMG). */
const museumCast = (
  spellId: string,
  held: readonly EffectChange[],
): CharmSpec => ({
  kind: "cast",
  spellId,
  uses: 1,
  free: ["vocal", "somatic", "material"],
  level: 4,
  days: CHARM_DAYS,
  held,
});

const MINUTE = { value: 1, units: "minutes" } as const;
const SENSE = "system.attributes.senses.ranges";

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
      free: [],
      days: null,
    },
    heroism: { kind: "potion", potionId: "dmgPotionOfHeroi", uses: 1 },
    vitality: { kind: "potion", potionId: "dmgPotionOfVital", uses: 1 },
    manifestDaanvi: UNTIL_USED,
    manifestDolurrh: UNTIL_USED,
    manifestFernia: UNTIL_USED,
    manifestIrian: UNTIL_USED,
    manifestLamannia: UNTIL_USED,
    manifestMabar: UNTIL_USED,
    manifestRisia: UNTIL_USED,
    manifestShavarath: UNTIL_USED,
    manifestSyrania: {
      kind: "timed",
      activation: "bonus",
      duration: MINUTE,
      changes: [
        change(
          "system.attributes.movement.speeds.fly",
          "upgrade",
          "@attributes.movement.speed",
        ),
      ],
      days: null,
    },
    manifestThelanis: UNTIL_USED,
    manifestXoriat: UNTIL_USED,
    museumArgonnessen: museumCast("phbsplDragonsBre", knows("draconic")),
    museumAshtakala: museumCast(
      "phbsplRayofSickn",
      knows("abyssal", "infernal"),
    ),
    // Staggering Smite isn't in dnd5e's SRD.
    museumDhakaan: {
      kind: "note",
      activation: "bonus",
      days: CHARM_DAYS,
      held: knows("goblin"),
    },
    museumKhyber: {
      kind: "timed",
      activation: "special",
      duration: MINUTE,
      changes: [change(`${SENSE}.truesight`, "upgrade", 60)],
      days: CHARM_DAYS,
      held: [change(`${SENSE}.darkvision`, "upgrade", 120)],
    },
    // Upgrade: a Strength already over 25 stays.
    museumXendrik: {
      kind: "timed",
      activation: "bonus",
      duration: { value: 1, units: "hours" },
      changes: [change("system.abilities.str.value", "upgrade", 25)],
      days: CHARM_DAYS,
      held: knows("giant"),
    },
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
  return spec.kind !== "potion" && spec.days !== null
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
