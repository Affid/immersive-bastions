import type { HookBus } from "./completions.ts";
import { REFRESH_HOOKS } from "./console.ts";
import type { ApplicationBase } from "./console-window.ts";
import {
  createRosterWindows,
  type RosterWindowDeps,
  type RosterWindows,
} from "./roster-window.ts";
import type { ActorDocument } from "./types.ts";

export interface RosterUiEnv {
  readonly hooks: HookBus;
  /** Foundry's window class, once Foundry has loaded it. */
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly deps: RosterWindowDeps;
}

export interface RosterUi {
  /** Opens a character's roster for its owner or a GM; false otherwise. */
  open(characterUuid: string): boolean;
  /** Redraws open rosters as documents change; called once at `ready`. */
  install(): void;
}

function characterFrom(
  uuid: string,
  env: RosterUiEnv,
): ActorDocument | undefined {
  const found = env.deps.port.fromUuidSync(uuid) as
    { type?: unknown } | undefined;
  return found?.type === "character" ? (found as ActorDocument) : undefined;
}

/** The rosters of every character, opened from the sheet, console or api. */
export function createRosterUi(env: RosterUiEnv): RosterUi {
  let windows: RosterWindows | undefined;
  return {
    open: (uuid) => {
      const character = characterFrom(uuid, env);
      const base = env.applicationBase();
      if (!character || !base || !env.deps.canManage(character)) return false;
      windows ??= createRosterWindows(base, env.deps);
      windows.open(character);
      return true;
    },
    install: () => {
      for (const hook of REFRESH_HOOKS)
        env.hooks.on(hook, () => windows?.refresh());
    },
  };
}
