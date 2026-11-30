import { applyAdoption } from "./adoption-apply.ts";

/**
 * The adoption wizard (docs/PLAN.md 8.10), a chunk of its own that only
 * GMs' clients load: on the first open, and on the active GM's client
 * when it applies a request.
 */
export const adoption = {
  apply: applyAdoption,
};

export type AdoptionChunk = typeof adoption;
