import { GIFT_CHARMS, type GiftCharm } from "./gifts.ts";
import { SECONDS_PER_DAY } from "./time.ts";

/**
 * Charms and Theater dice (docs/PLAN.md 8.6, M6 part 3), mechanics only.
 * A facility charm comes after a long rest at the bastion, lasts 7 days or
 * until used, and isn't given again while held; the Observatory's gifts
 * last until used. The built-in items cast dnd5e's own SRD spells (same
 * ids as the Player's Handbook's) or copy dnd5e's SRD potions.
 */
export const FACILITY_CHARMS = [
  "arcaneStudy",
  "sanctuary",
  "reliquary",
  "sanctum",
  "observatory",
] as const;
export type FacilityCharm = (typeof FACILITY_CHARMS)[number];
export type CharmKey = FacilityCharm | GiftCharm;

export const CHARM_KEYS: readonly CharmKey[] = [
  ...FACILITY_CHARMS,
  ...GIFT_CHARMS,
];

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
export const isCharmKey = oneOf(CHARM_KEYS);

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

/** The module's flag on a charm or a Theater die it gave. */
export type RestItemFlag =
  | {
      readonly kind: "charm";
      readonly key: CharmKey;
      /** The room that gave it; null for a gift. */
      readonly facilityId: string | null;
      readonly expiresAt: number | null;
    }
  | { readonly kind: "theaterDie"; readonly faces: 6 | 8 | 10 };

const ID = /^[A-Za-z0-9]{1,64}$/;
const FACES = [6, 8, 10] as const;

function readCharmFlag(p: Readonly<Record<string, unknown>>) {
  const { key, facilityId, expiresAt } = p;
  if (!isCharmKey(key)) return undefined;
  if (
    facilityId !== null &&
    !(typeof facilityId === "string" && ID.test(facilityId))
  )
    return undefined;
  if (
    expiresAt !== null &&
    !(typeof expiresAt === "number" && Number.isFinite(expiresAt))
  )
    return undefined;
  return { kind: "charm", key, facilityId, expiresAt } as const;
}

export function readRestItemFlag(raw: unknown): RestItemFlag | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Readonly<Record<string, unknown>>;
  if (p.kind === "charm") return readCharmFlag(p);
  if (p.kind !== "theaterDie") return undefined;
  const faces = FACES.find((f) => f === p.faces);
  return faces === undefined ? undefined : { kind: "theaterDie", faces };
}

export function isExpired(flag: RestItemFlag, now: number): boolean {
  return (
    flag.kind === "charm" && flag.expiresAt !== null && now >= flag.expiresAt
  );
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
