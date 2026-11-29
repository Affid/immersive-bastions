import { WEAPONS } from "../domain/weapons.ts";

/**
 * dnd5e's base weapon names (docs/PLAN.md 8.6, M6 part 2): from the base
 * items `CONFIG.DND5E.weaponIds` points at, else the key itself.
 */
interface WeaponGlobals {
  CONFIG?: { DND5E?: { weaponIds?: Readonly<Record<string, unknown>> } };
  fromUuidSync?(uuid: string, options?: object): { name?: unknown } | null;
}

export function liveWeaponName(key: string): string {
  const g = globalThis as WeaponGlobals;
  const ids = g.CONFIG?.DND5E?.weaponIds ?? {};
  const uuid = Object.hasOwn(ids, key) ? ids[key] : undefined;
  try {
    const found =
      typeof uuid === "string"
        ? g.fromUuidSync?.(uuid, { strict: false })
        : null;
    return typeof found?.name === "string" ? found.name : key;
  } catch {
    // An index not loaded yet: the key still names the weapon.
    return key;
  }
}

export function liveWeaponChoices(): readonly {
  readonly key: string;
  readonly name: string;
}[] {
  return WEAPONS.map((key) => ({ key, name: liveWeaponName(key) })).sort(
    (a, b) => a.name.localeCompare(b.name),
  );
}
