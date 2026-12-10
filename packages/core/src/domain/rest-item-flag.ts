import {
  MANIFEST_CHARMS,
  MUSEUM_CHARMS,
  type ManifestCharm,
  type MuseumCharm,
} from "./khorvaire-charms.ts";
import {
  FACILITY_CHARMS,
  GIFT_CHARMS,
  type FacilityCharm,
  type GiftCharm,
} from "./rest-rooms.ts";

/**
 * The module's flag on a charm or Theater die it gave (docs/PLAN.md 8.6,
 * M6 part 3), read with limits; apart from the charms' specs so the
 * windows can read it without them. The Manifest Zone's and Museum's
 * charms have a key each (docs/PLAN-KHORVAIRE-ROOMS.md 6.1).
 */
export type CharmKey = FacilityCharm | GiftCharm | ManifestCharm | MuseumCharm;

export const CHARM_KEYS: readonly CharmKey[] = [
  ...FACILITY_CHARMS,
  ...GIFT_CHARMS,
  ...MANIFEST_CHARMS,
  ...MUSEUM_CHARMS,
];

export function isCharmKey(value: unknown): value is CharmKey {
  return (
    typeof value === "string" &&
    (CHARM_KEYS as readonly string[]).includes(value)
  );
}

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

const isFacilityId = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && ID.test(value));

const isExpiry = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value));

export function readRestItemFlag(raw: unknown): RestItemFlag | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const p = raw as Readonly<Record<string, unknown>>;
  if (p.kind === "charm") {
    const { key, facilityId, expiresAt } = p;
    if (!isCharmKey(key) || !isFacilityId(facilityId) || !isExpiry(expiresAt))
      return undefined;
    return { kind: "charm", key, facilityId, expiresAt };
  }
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
