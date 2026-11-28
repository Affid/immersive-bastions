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
 * `load` runs on the first use. A failed load goes to `failed`; an error
 * thrown by `fn` goes to `onError`, since the load itself worked.
 */
export function lazyUse<T>(
  load: () => Promise<T>,
  failed: (error: unknown) => void,
  onError: (error: unknown) => void,
): LazyUse<T> {
  let loading: Promise<T> | undefined;
  const get = (): Promise<T> =>
    (loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error;
    }));
  return (fn) => {
    get().then((value) => {
      try {
        fn(value);
      } catch (error) {
        onError(error);
      }
    }, failed);
  };
}

export interface LoadFailureEnv {
  readonly onError: (error: unknown) => void;
  readonly notify: FoundryPort["notify"];
  readonly localize: (key: string) => string;
}

/** A failed load: logged, and the user asked to reload the page. */
export function loadFailure(env: LoadFailureEnv): (error: unknown) => void {
  return (error) => {
    env.onError(error);
    env.notify("error", env.localize(`${MODULE_ID}.windows.loadFailed`));
  };
}
