import { MODULE_ID } from "../constants.ts";
import type { FoundryPort } from "./port.ts";

/**
 * Windows load on demand, from chunks next to the module's entry
 * (docs/PLAN.md 8.9). One load serves every open while it runs; a load that
 * fails is reported and forgotten, so the next open tries again.
 */

/** Runs `fn` with the loaded value, once it is there. */
export type LazyUse<T> = (fn: (value: T) => void) => void;

/**
 * `load` runs on the first use. A failed load goes to `failed`, once
 * however many uses waited for it; an error thrown by `fn` goes to
 * `onError`, since the load itself worked.
 */
export function lazyUse<T>(
  load: () => Promise<T>,
  failed: (error: unknown) => void,
  onError: (error: unknown) => void,
): LazyUse<T> {
  const get = lazyLoad(load, failed);
  return (fn) => {
    get().then(
      (value) => {
        try {
          fn(value);
        } catch (error) {
          onError(error);
        }
      },
      // Reported once, above, for every use that waited.
      () => undefined,
    );
  };
}

/**
 * `load` runs on the first call; every call while it runs shares it. A
 * failed load goes to `failed` once, rejects those calls, and is forgotten,
 * so the next call tries again.
 */
export function lazyLoad<T>(
  load: () => Promise<T>,
  failed: (error: unknown) => void,
): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((error: unknown) => {
      loading = undefined;
      failed(error);
      throw error;
    }));
}

/** A failed load: logged, and the user asked to reload the page. */
export function loadFailure(
  port: Pick<FoundryPort, "notify" | "localize">,
  onError: (error: unknown) => void,
): (error: unknown) => void {
  return (error) => {
    onError(error);
    port.notify("error", port.localize(`${MODULE_ID}.windows.loadFailed`));
  };
}
