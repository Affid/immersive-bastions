import { applyAdoption } from "./adoption-apply.ts";
import { createAdoptionWindow } from "./adoption-window.ts";

/**
 * The adoption wizard (docs/PLAN.md 8.10), a chunk of its own that only
 * GMs' clients load: on the first open, and on the active GM's client
 * when it applies a request.
 */
export const adoption = {
  apply: applyAdoption,
  createWindow: createAdoptionWindow,
};

export type AdoptionChunk = typeof adoption;
