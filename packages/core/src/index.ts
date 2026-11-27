import "./foundry/globals.ts";
import { createActions } from "./foundry/actions.ts";
import { createConsole } from "./foundry/console.ts";
import { createRunner } from "./foundry/run-control.ts";
import {
  extendCompendiumIndex,
  liveAsk,
  liveBrowseActor,
  liveConfirm,
  liveConsoleUi,
  liveRun,
  liveStartEnv,
} from "./foundry/live-env.ts";
import { createRosterUi } from "./foundry/roster-ui.ts";
import { registerSettings } from "./foundry/settings.ts";
import {
  consoleEnv,
  rosterDeps,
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
  const rosterUi = createRosterUi({
    hooks: env.hooks,
    applicationBase: liveConsoleUi().applicationBase,
    deps: { ...rosterDeps(env), confirm: liveConfirm, onError: logError },
  });
  const openRoster = (uuid: string): boolean => rosterUi.open(uuid);
  const turnConsole = createConsole(
    consoleEnv(env, liveConsoleUi(), { runner, live }, openRoster),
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
      openRoster,
    })),
    onReady: () => {
      startModule(env, {
        openRoster,
        confirm: liveConfirm,
        browseActor: liveBrowseActor,
        ask: liveAsk,
      });
      turnConsole.install();
      rosterUi.install();
    },
  });
});
