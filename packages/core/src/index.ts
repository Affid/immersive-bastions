import "./foundry/globals.ts";
import { createActions } from "./foundry/actions.ts";
import { createConsole } from "./foundry/console.ts";
import { createRunner } from "./foundry/run-control.ts";
import {
  extendCompendiumIndex,
  liveConsoleUi,
  liveRun,
  liveStartEnv,
} from "./foundry/live-env.ts";
import { registerSettings } from "./foundry/settings.ts";
import {
  consoleEnv,
  runnerDeps,
  startEarly,
  startModule,
  turnDeps,
} from "./foundry/start.ts";
import { installModule } from "./install.ts";
import { logError } from "./log.ts";

Hooks.once("init", () => {
  registerSettings(game.settings);
  extendCompendiumIndex();
  const env = liveStartEnv(logError);
  const live = liveRun();
  const runner = createRunner(runnerDeps(env, live));
  runner.install(env.hooks);
  const turnConsole = createConsole(
    consoleEnv(env, liveConsoleUi(), { runner, live }),
  );
  startEarly(env);
  installModule({
    game,
    hooks: Hooks,
    onError: logError,
    actions: createActions(() => ({
      ...turnDeps(env),
      isGM: env.isGM,
      isOwner: env.isOwner,
      openConsole: () => turnConsole.open(),
    })),
    onReady: () => {
      startModule(env);
      turnConsole.install();
    },
  });
});
