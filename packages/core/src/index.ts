import "../styles/immersive-bastions.css";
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
import { liveGmChannel } from "./foundry/live-gm.ts";
import { createRosterUi } from "./foundry/roster-ui.ts";
import { registerSettings } from "./foundry/settings.ts";
import {
  characterQueue,
  consoleEnv,
  gmActions,
  rosterDeps,
  runnerDeps,
  startEarly,
  startModule,
  turnDeps,
  type StartEnv,
} from "./foundry/start.ts";
import { installModule } from "./install.ts";
import { logError } from "./log.ts";

/** The windows: the run, the roster and the Turn Console. */
function createUi(env: StartEnv) {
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
  return { rosterUi, openRoster, turnConsole };
}

Hooks.once("init", () => {
  registerSettings(game.settings);
  extendCompendiumIndex();
  const gm = liveGmChannel(logError);
  const env = liveStartEnv(logError, gm.ask);
  gm.install(gmActions(env), () => env.port.isActiveGM(), characterQueue);
  const { rosterUi, openRoster, turnConsole } = createUi(env);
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
      try {
        startModule(env, {
          openRoster,
          confirm: liveConfirm,
          browseActor: liveBrowseActor,
          ask: liveAsk,
        });
        turnConsole.install();
        rosterUi.install();
      } finally {
        // Requests that waited for the start run now, or fail on their own.
        gm.markStarted();
      }
    },
  });
});
