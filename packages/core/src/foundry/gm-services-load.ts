import type { GmServices } from "./gm-services.ts";

/**
 * GM-only work loads from a chunk of its own (docs/PLAN.md 8.9), which
 * only a GM's client fetches: in the background at startup, and awaited
 * where it is needed. Players never fetch it.
 */
export type LoadServices = () => Promise<GmServices>;

/**
 * One load serves every call. A failed load is tried once more within
 * the same call, so a call makes at most two attempts and rejects with
 * the second error; a failure is then forgotten, and the next call
 * starts again.
 */
export function servicesLoader(load: () => Promise<GmServices>): LoadServices {
  let loading: Promise<GmServices> | undefined;
  return () =>
    (loading ??= load()
      .catch(() => load())
      .catch((error: unknown) => {
        loading = undefined;
        throw error;
      }));
}
