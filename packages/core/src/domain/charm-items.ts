import { CHARM_KEYS, isCharmKey, type CharmKey } from "./charms.ts";

/**
 * The GM's charm items (docs/PLAN.md 8.6, M6 part 3): per charm, an item
 * from a compendium or the world given instead of the module's own. A
 * world setting, stored as `{ items }`; `{}` means the built-in items.
 */
export type CharmPicks = Readonly<Partial<Record<CharmKey, string>>>;

const ITEM_UUID =
  /^(?:Compendium\.[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9_-]{1,64}\.)?Item\.[A-Za-z0-9]{1,64}$/;

export function isItemUuid(value: unknown): value is string {
  return typeof value === "string" && ITEM_UUID.test(value);
}

export function readCharmPicks(raw: unknown): CharmPicks {
  if (typeof raw !== "object" || raw === null) return {};
  const items = (raw as { readonly items?: unknown }).items;
  if (typeof items !== "object" || items === null || Array.isArray(items))
    return {};
  const source = items as Readonly<Record<string, unknown>>;
  const entries = CHARM_KEYS.flatMap((key) => {
    const uuid = Object.hasOwn(source, key) ? source[key] : undefined;
    return isItemUuid(uuid) ? [[key, uuid] as const] : [];
  });
  return Object.freeze(Object.fromEntries(entries));
}

export function pickOf(picks: CharmPicks, key: CharmKey): string | undefined {
  return Object.hasOwn(picks, key) ? picks[key] : undefined;
}

/** A copy with one charm set, or cleared with null. */
export function withPick(
  picks: CharmPicks,
  key: CharmKey,
  uuid: string | null,
): CharmPicks {
  if (!isCharmKey(key)) return picks;
  const rest = Object.fromEntries(
    Object.entries(picks).filter(([k]) => k !== key),
  );
  return Object.freeze(
    uuid && isItemUuid(uuid) ? { ...rest, [key]: uuid } : rest,
  );
}

export function storedPicks(picks: CharmPicks): { readonly items: CharmPicks } {
  return { items: { ...picks } };
}
