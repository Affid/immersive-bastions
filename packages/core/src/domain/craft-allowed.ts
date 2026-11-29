/**
 * Ordinary items no tool list knows that a GM accepted (M6 part 4,
 * choice 2): remembered per facility type in a hidden world setting, as
 * SRD 5.2.1 has the GM assign a tool to unlisted items. Keyed by the
 * item's identifier, else by the compendium item it came from.
 */
import { canonicalId } from "./tool-crafts.ts";

export type CraftAllowed = Readonly<Record<string, readonly string[]>>;

const MAX_KEY = 200;
const MAX_ITEMS = 500;
const MAX_TYPES = 50;
const KEY = /^(id|uuid):\S{1,200}$/;
const ROOM_TYPE = /^[A-Za-z][A-Za-z0-9]{0,63}$/;

export function craftKey(
  identifier: string,
  sourceUuid: string | undefined,
): string | undefined {
  const key = identifier
    ? `id:${canonicalId(identifier)}`
    : sourceUuid
      ? `uuid:${sourceUuid}`
      : undefined;
  return key && key.length <= MAX_KEY && KEY.test(key) ? key : undefined;
}

function roomTypes(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const kept: string[] = [];
  for (const value of raw.slice(0, MAX_TYPES))
    if (typeof value === "string" && ROOM_TYPE.test(value))
      if (!kept.includes(value)) kept.push(value);
  return Object.freeze(kept);
}

export function readCraftAllowed(raw: unknown): CraftAllowed {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .slice(0, MAX_ITEMS)
    .filter(([key]) => key.length <= MAX_KEY && KEY.test(key))
    .map(([key, value]) => [key, roomTypes(value)] as const)
    .filter(([, types]) => types.length > 0);
  return Object.freeze(Object.fromEntries(entries));
}

export function isRemembered(
  allowed: CraftAllowed,
  key: string,
  subtype: string,
): boolean {
  return (
    Object.hasOwn(allowed, key) && (allowed[key]?.includes(subtype) ?? false)
  );
}

/** The map with the item allowed in rooms of this type too. */
export function remember(
  allowed: CraftAllowed,
  key: string,
  subtype: string,
): CraftAllowed {
  if (isRemembered(allowed, key, subtype)) return allowed;
  const types = Object.hasOwn(allowed, key) ? (allowed[key] ?? []) : [];
  return readCraftAllowed({ ...allowed, [key]: [...types, subtype] });
}
