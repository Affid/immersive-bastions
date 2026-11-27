import { MODULE_ID } from "./constants.ts";
import type { BastionActions } from "./foundry/actions.ts";
import type { FoundryGame, FoundryHooks } from "./foundry/globals.ts";

export type Phase = "starting" | "ready" | "failed";

export interface ModuleState {
  readonly phase: Phase;
}

/** What other modules and the tests read from `game.modules.get(id).api`. */
export interface ImmersiveBastionsApi {
  readonly version: string;
  readonly state: { get(): ModuleState };
  /** Bastion actions for macros; absent in tests that don't need them. */
  readonly bastion?: BastionActions;
}

export interface InstallDeps {
  readonly game: FoundryGame;
  readonly hooks: FoundryHooks;
  /** Errors no caller can catch, such as a failing ready step. */
  readonly onError: (error: unknown) => void;
  /** Work that needs Foundry ready, such as registering hooks on documents. */
  readonly onReady?: () => void;
  readonly actions?: BastionActions;
}

/**
 * Called in `init`: puts the frozen api on the module, and marks it ready
 * once Foundry is, after the ready step has run.
 */
export function installModule(deps: InstallDeps): ImmersiveBastionsApi {
  const { game, hooks, onError, onReady, actions } = deps;
  const mod = game.modules.get(MODULE_ID);
  if (!mod) throw new Error(`Module "${MODULE_ID}" is not installed`);

  let state: ModuleState = Object.freeze({ phase: "starting" });
  const view = Object.freeze({ get: (): ModuleState => state });
  const api: ImmersiveBastionsApi = Object.freeze({
    version: mod.version,
    state: view,
    ...(actions ? { bastion: actions } : {}),
  });
  mod.api = api;

  hooks.once("ready", () => {
    try {
      onReady?.();
      state = Object.freeze({ phase: "ready" });
    } catch (error: unknown) {
      state = Object.freeze({ phase: "failed" });
      onError(error);
    }
  });
  return api;
}
