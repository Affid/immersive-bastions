/**
 * The parts of Foundry's globals the module uses. Kept narrow on purpose:
 * it grows with the module, and the fakes in its tests satisfy it
 * structurally. Shapes follow Foundry v14.
 */
export interface FoundryModule {
  readonly id: string;
  readonly version: string;
  /** Where a module offers its api to others. */
  api?: unknown;
}

export interface FoundryGame {
  readonly modules: { get(id: string): FoundryModule | undefined };
  readonly settings: {
    register(namespace: string, key: string, data: object): void;
    get(namespace: string, key: string): unknown;
  };
}

/** A hook listener; Foundry passes whatever the hook was called with. */
type HookListener = (...args: never[]) => unknown;

export interface FoundryHooks {
  once(hook: string, fn: HookListener): number;
  /** Calls every listener; one that throws is logged, not rethrown. */
  callAll(hook: string, ...args: unknown[]): boolean;
}

declare global {
  var game: FoundryGame;
  var Hooks: FoundryHooks;
}
