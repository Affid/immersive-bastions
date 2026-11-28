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
