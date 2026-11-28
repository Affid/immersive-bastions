/**
 * Node's stand-in for Foundry's deletion marker, the global `_del`. The
 * test setup file puts it on `globalThis`; the fakes delete a key whose
 * value is this marker, as Foundry does.
 */

export const DELETED: object = Object.freeze({ standIn: "ForcedDeletion" });

export const isDeletion = (value: unknown): boolean => value === DELETED;
