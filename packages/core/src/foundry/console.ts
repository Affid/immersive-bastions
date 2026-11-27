import { MODULE_ID } from "../constants.ts";
import type { HookBus } from "./completions.ts";
import { placeConsoleButton, type ButtonDocument } from "./console-button.ts";
import {
  createConsoleWindow,
  type ApplicationBase,
  type ConsoleDeps,
  type ConsoleWindow,
} from "./console-window.ts";
import {
  createRunWindow,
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

/** Changes that can alter a forecast. */
const REFRESH_HOOKS: readonly string[] = [
  "createActor",
  "updateActor",
  "deleteActor",
  "createItem",
  "updateItem",
  "deleteItem",
  "updateSetting",
];

/** The GM's Turn Console: one window, created when first opened. */
export function createConsole(env: ConsoleEnv): TurnConsole {
  let window: ConsoleWindow | undefined;

  let runWindow: RunWindow | undefined;

  const openRun = (base: ApplicationBase, run: RunWindowDeps): void => {
    if (!env.isGM()) return;
    runWindow ??= createRunWindow(base, run);
    runWindow.open();
  };

  const open = (): boolean => {
    if (!env.isGM()) return false;
    const base = env.ui.applicationBase();
    if (!base) return false;
    const { run } = env;
    window ??= createConsoleWindow(base, {
      ...env.deps,
      ...(run
        ? {
            openRun: () => {
              openRun(base, run);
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
      for (const hook of REFRESH_HOOKS)
        env.hooks.on(hook, () => window?.refresh());
      env.hooks.on("updateSetting", (setting: { key?: string }) => {
        // Once dnd5e has added, moved or removed its own button.
        if (setting.key?.startsWith("dnd5e.")) setTimeout(place, 0);
      });
    },
  };
}
