import { MODULE_ID } from "../constants.ts";
import { missedWeeks } from "../domain/run.ts";
import type { HookBus } from "./completions.ts";
import { placeConsoleButton, type ButtonDocument } from "./console-button.ts";
import {
  createConsoleWindow,
  type ApplicationBase,
  type ConsoleDeps,
  type ConsoleWindow,
} from "./console-window.ts";
import { runOwners } from "./run-preview.ts";
import {
  createRunWindow,
  type Jump,
  type RunWindow,
  type RunWindowDeps,
} from "./run-window.ts";

/** What the browser gives the console: Foundry's window class, the page. */
export interface ConsoleUi {
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly document: () => ButtonDocument | undefined;
  /** dnd5e's bastions are switched on. */
  readonly bastionsEnabled: () => boolean;
}

export interface ConsoleEnv {
  readonly hooks: HookBus;
  readonly isGM: () => boolean;
  readonly ui: ConsoleUi;
  readonly deps: ConsoleDeps;
  /** "Play through weeks", opened from the console; absent without a runner. */
  readonly run?: RunWindowDeps;
}

export interface TurnConsole {
  /** Opens the console for a GM; false for anyone else. */
  open(): boolean;
  /** Places the button and listens for changes; called once at `ready`. */
  install(): void;
}

const SECONDS_PER_DAY = 86_400;

/** Changes that can alter a forecast or a roster. */
export const REFRESH_HOOKS: readonly string[] = [
  "createActor",
  "updateActor",
  "deleteActor",
  "createItem",
  "updateItem",
  "deleteItem",
  "updateSetting",
];

/**
 * One clock change of a turn or more, made outside a run on the active
 * GM's client, offers to play the turns it skipped (docs/PLAN.md 13, item 17).
 */
function missedJump(
  delta: number,
  ui: ConsoleUi,
  run: RunWindowDeps,
): Jump | undefined {
  if (!run.port.isActiveGM() || run.runner.isRunning()) return undefined;
  const weeks = missedWeeks(delta, run.port.turnDays());
  if (weeks < 1 || !ui.bastionsEnabled() || runOwners(run).length === 0)
    return undefined;
  return { weeks, days: Math.floor(delta / SECONDS_PER_DAY) };
}

/** Keeps the button, the console and clock jumps in step with Foundry. */
function listen(
  env: ConsoleEnv,
  on: {
    readonly place: () => void;
    readonly refresh: () => void;
    readonly jump: (jump: Jump) => void;
  },
): void {
  for (const hook of REFRESH_HOOKS) env.hooks.on(hook, on.refresh);
  const { run } = env;
  if (run)
    env.hooks.on("updateWorldTime", (_worldTime: number, delta: number) => {
      const jump = missedJump(delta, env.ui, run);
      if (jump) on.jump(jump);
    });
  env.hooks.on("updateSetting", (setting: { key?: string }) => {
    // Once dnd5e has added, moved or removed its own button.
    if (setting.key?.startsWith("dnd5e.")) setTimeout(on.place, 0);
  });
}

/** The GM's Turn Console: one window, created when first opened. */
export function createConsole(env: ConsoleEnv): TurnConsole {
  let window: ConsoleWindow | undefined;
  let runWindow: RunWindow | undefined;

  const openRun = (jump?: Jump): void => {
    const base = env.ui.applicationBase();
    if (!env.isGM() || !base || !env.run) return;
    runWindow ??= createRunWindow(base, env.run);
    runWindow.open(jump);
  };

  const open = (): boolean => {
    const base = env.ui.applicationBase();
    if (!env.isGM() || !base) return false;
    window ??= createConsoleWindow(base, {
      ...env.deps,
      ...(env.run
        ? {
            openRun: () => {
              openRun();
            },
          }
        : {}),
    });
    window.open();
    return true;
  };

  const place = (): void => {
    placeConsoleButton(env.ui.document(), {
      enabled: () => env.isGM() && env.ui.bastionsEnabled(),
      label: env.deps.port.localize(`${MODULE_ID}.console.open`),
      open: () => {
        open();
      },
    });
  };

  return {
    open,
    install: () => {
      place();
      listen(env, {
        place,
        refresh: () => {
          window?.refresh();
          runWindow?.refresh();
        },
        jump: openRun,
      });
    },
  };
}
