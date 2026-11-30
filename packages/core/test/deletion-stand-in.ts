/**
 * Node's stand-in for Foundry's deletion marker, the global `_del`. The
 * test setup file puts it on `globalThis`; the fakes delete a key whose
 * value is this marker, as Foundry does.
 */

export const DELETED: object = Object.freeze({ standIn: "ForcedDeletion" });

export const isDeletion = (value: unknown): boolean => value === DELETED;

/** Node's stand-in for Foundry's `_replace(value)`: replaces a key whole. */
const REPLACES = Symbol("ForcedReplacement");

export function replaced(value: unknown): object {
  return Object.freeze({ [REPLACES]: value });
}

/** The value a replacement marker carries; undefined for anything else. */
export function replacementOf(value: unknown): { value: unknown } | undefined {
  return typeof value === "object" && value !== null && REPLACES in value
    ? { value: (value as Record<symbol, unknown>)[REPLACES] }
    : undefined;
}

/**
 * Foundry v14 validates `ownership` as a mapping of user ids to levels,
 * so a deletion marker inside it fails the update; the fakes refuse it.
 */
export function refuseDeletionIn(path: string, value: unknown): void {
  if (path.startsWith("ownership.") && isDeletion(value))
    throw new Error(
      `${path}: ownership is not a mapping of user IDs and permission levels`,
    );
}

/** Foundry v14 deprecates `-=key` and `==key` names; the fakes refuse them. */
export function refuseOldKey(key: string): void {
  if (key.startsWith("-=") || key.startsWith("=="))
    throw new Error(`Deprecated key "${key}": use deletion() instead`);
}
