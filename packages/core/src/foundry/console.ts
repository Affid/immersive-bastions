import { MODULE_ID } from "../constants.ts";
import { missedWeeks } from "../domain/run.ts";
import type { HookBus } from "./completions.ts";
import {
  placeConsoleButton,
  placeDirectoryButton,
  type ButtonDocument,
  type DirectoryRoot,
} from "./console-button.ts";
import type {
  ApplicationBase,
  ConsoleDeps,
  ConsoleWindow,
} from "./console-window.ts";
import { lazyUse } from "./lazy-load.ts";
import { runOwners } from "./run-preview.ts";
import type { Jump, RunWindow, RunWindowDeps } from "./run-window.ts";

/** What the browser gives the console: Foundry's window class, the page. */
export interface ConsoleUi {
  readonly applicationBase: () => ApplicationBase | undefined;
  readonly document: () => ButtonDocument | undefined;
  /** dnd5e's bastions are switched on. */
  readonly bastionsEnabled: () => boolean;
}

/** Makes the console window, once its chunk has loaded. */
export type MakeConsoleWindow = (
  base: ApplicationBase,
  deps: ConsoleDeps,
) => ConsoleWindow;

/** Makes the run window, once its chunk has loaded. */
export type MakeRunWindow = (
  base: ApplicationBase,
  deps: RunWindowDeps,
) => RunWindow;

/** What the console needs besides its windows' chunks. */
export interface ConsoleSetup {
  readonly hooks: HookBus;
  readonly isGM: () => boolean;
  readonly ui: ConsoleUi;
  readonly deps: ConsoleDeps;
  /** "Play through weeks", opened from the console; absent without a runner. */
  readonly run?: RunWindowDeps;
}

export interface ConsoleEnv extends ConsoleSetup {
  /** Loads each window's maker from its chunk, on its first open. */
  readonly load: {
    readonly console: () => Promise<MakeConsoleWindow>;
    readonly run: () => Promise<MakeRunWindow>;
  };
  /** A chunk that failed to load, reported to the user. */
  readonly failed: (error: unknown) => void;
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
    readonly refresh: (changed?: unknown) => void;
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

/** A window made on its first open, once its chunk has loaded. */
interface WindowOpener<Open> {
  readonly open: Open;
  /** Draws the window again, if it was made; the changed document, if any. */
  readonly refresh: (changed?: unknown) => void;
}

/** "Play through weeks": for a GM, with a runner, after its chunk loads. */
function runOpener(env: ConsoleEnv): WindowOpener<(jump?: Jump) => void> {
  let made: RunWindow | undefined;
  const onError = env.run?.onError ?? env.deps.onError;
  const use = lazyUse(env.load.run, env.failed, onError);
  return {
    open: (jump) => {
      const base = env.ui.applicationBase();
      const { run } = env;
      if (!env.isGM() || !base || !run) return;
      use((make) => {
        if (!env.isGM()) return;
        made ??= make(base, run);
        made.open(jump);
      });
    },
    refresh: () => made?.refresh(),
  };
}

/** The console window: for a GM, after its chunk loads; false if refused. */
function consoleOpener(
  env: ConsoleEnv,
  openRun: () => void,
): WindowOpener<() => boolean> {
  let made: ConsoleWindow | undefined;
  const use = lazyUse(env.load.console, env.failed, env.deps.onError);
  const deps: ConsoleDeps = { ...env.deps, ...(env.run ? { openRun } : {}) };
  return {
    open: () => {
      const base = env.ui.applicationBase();
      if (!env.isGM() || !base) return false;
      // Asked for now; the window opens once its chunk is there.
      use((make) => {
        if (!env.isGM()) return;
        made ??= make(base, deps);
        made.open();
      });
      return true;
    },
    refresh: (changed) => made?.refresh(changed),
  };
}

/** The GM's Turn Console: one window, created when first opened. */
export function createConsole(env: ConsoleEnv): TurnConsole {
  const runWindow = runOpener(env);
  const consoleWindow = consoleOpener(env, () => {
    runWindow.open();
  });

  const l = (key: string): string => env.deps.port.localize(key);
  const place = (): void => {
    placeConsoleButton(env.ui.document(), {
      enabled: () => env.isGM() && env.ui.bastionsEnabled(),
      label: l(`${MODULE_ID}.console.open`),
      open: () => {
        consoleWindow.open();
      },
    });
  };

  const placeInDirectory = (root: unknown): void => {
    placeDirectoryButton(root as DirectoryRoot | null, env.ui.document(), {
      isGM: env.isGM,
      label: l(`${MODULE_ID}.console.directory`),
      tooltip: l(`${MODULE_ID}.console.open`),
      open: () => {
        consoleWindow.open();
      },
    });
  };

  return {
    open: consoleWindow.open,
    install: () => {
      place();
      // The directory may have drawn before `ready`; then on each draw.
      placeInDirectory(env.ui.document()?.getElementById("actors"));
      env.hooks.on("renderActorDirectory", (_app: unknown, html: unknown) => {
        placeInDirectory(html);
      });
      listen(env, {
        place,
        refresh: (changed) => {
          consoleWindow.refresh(changed);
          runWindow.refresh();
        },
        jump: runWindow.open,
      });
    },
  };
}
