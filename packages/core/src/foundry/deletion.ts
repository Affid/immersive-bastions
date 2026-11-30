/**
 * Foundry's value that deletes a key in an update:
 * `{ "flags.immersive-bastions.visits.abc": deletion() }`. v14 replaced
 * the old key names with a `-=` prefix with it; they warn until v16
 * drops them.
 */

interface DeletionGlobals {
  readonly _del?: unknown;
}

/**
 * Foundry's deletion marker (the global `_del`). Throws when there is
 * none, rather than write the wrong value into a document.
 */
export function deletion(): object {
  const marker = (globalThis as DeletionGlobals)._del;
  if (typeof marker !== "object" || marker === null)
    throw new Error("Foundry's deletion marker (_del) is missing");
  return marker;
}

interface ReplacementGlobals {
  readonly _replace?: unknown;
}

/**
 * Foundry's marker that replaces a key whole instead of merging into it
 * (the global `_replace`): `{ ownership: replacement({ default: 0 }) }`.
 * v14 validates `ownership` as a mapping of user ids to levels, so a
 * deletion marker inside it fails the update; a user leaves ownership by
 * a replacement without them. Throws when there is none.
 */
export function replacement(value: object): object {
  const make = (globalThis as ReplacementGlobals)._replace;
  if (typeof make !== "function")
    throw new Error("Foundry's replacement marker (_replace) is missing");
  return (make as (value: object) => object)(value);
}
