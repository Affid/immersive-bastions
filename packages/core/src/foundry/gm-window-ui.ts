import type { ApplicationBase } from "./console-window.ts";
import { lazyUse } from "./lazy-load.ts";

/**
 * Opens one of the GM's windows (the slot table, the charm items) from
 * the module's settings and the api. The window loads on the first open,
 * from a chunk of its own.
 */
export interface GmWindowUiEnv<D extends { onError(error: unknown): void }, W> {
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly isGM: () => boolean;
  readonly deps: D;
  /** Loads the window's maker from its chunk, on the first open. */
  readonly load: () => Promise<(base: ApplicationBase, deps: D) => W>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed: (error: unknown) => void;
}

export interface GmWindowUi {
  /** Opens the window for a GM; false otherwise, and nothing loads. */
  readonly open: () => boolean;
}

export function createGmWindowUi<
  D extends { onError(error: unknown): void },
  W extends { open(): void },
>(env: GmWindowUiEnv<D, W>): GmWindowUi {
  let shown: W | undefined;
  const use = lazyUse(env.load, env.failed, (error: unknown) => {
    env.deps.onError(error);
  });
  return {
    open: () => {
      const base = env.applicationBase();
      if (!env.isGM() || !base) return false;
      // Asked for now; the window opens once its chunk is there.
      use((make) => {
        if (!env.isGM()) return;
        shown ??= make(base, env.deps);
        shown.open();
      });
      return true;
    },
  };
}
