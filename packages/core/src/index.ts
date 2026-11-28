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
import { presetEnv } from "./foundry/presets.ts";
import { createPresetsUi } from "./foundry/presets-ui.ts";
import { createRosterUi } from "./foundry/roster-ui.ts";
import { readSettings, registerSettings } from "./foundry/settings.ts";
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

/** The GM's room presets windows. */
function createPresetsWindowUi(env: StartEnv) {
  return createPresetsUi({
    hooks: env.hooks,
    applicationBase: liveConsoleUi().applicationBase,
    isGM: env.isGM,
    deps: {
      env: presetEnv(env.port, env.presetSource, logError),
      automatic: () => readSettings(env.settings).applyPresets,
      confirm: liveConfirm,
    },
  });
}

/** The windows: the run, the roster, the presets and the Turn Console. */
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
  const presetsUi = createPresetsWindowUi(env);
  const openPresets = (uuid: string): boolean => presetsUi.open(uuid);
  return { rosterUi, openRoster, turnConsole, presetsUi, openPresets };
}

Hooks.once("init", () => {
  registerSettings(game.settings);
  extendCompendiumIndex();
  const gm = liveGmChannel(logError);
  const env = liveStartEnv(logError, gm.ask);
  gm.install(gmActions(env), () => env.port.isActiveGM(), characterQueue);
  const { rosterUi, openRoster, turnConsole, presetsUi, openPresets } =
    createUi(env);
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
      openPresets,
    })),
    onReady: () => {
      try {
        startModule(env, {
          openRoster,
          openPresets,
          confirm: liveConfirm,
          browseActor: liveBrowseActor,
          ask: liveAsk,
        });
        turnConsole.install();
        rosterUi.install();
        presetsUi.install();
      } finally {
        // Requests that waited for the start run now, or fail on their own.
        gm.markStarted();
      }
    },
  });
});
