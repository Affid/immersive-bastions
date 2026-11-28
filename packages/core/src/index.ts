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
import { overviewPart } from "./foundry/bastion-overview.ts";
import { roomsPart } from "./foundry/bastion-rooms.ts";
import { createBastionUi } from "./foundry/bastion-ui.ts";
import { presetEnv } from "./foundry/presets.ts";
import { createPresetsUi } from "./foundry/presets-ui.ts";
import { createRosterUi } from "./foundry/roster-ui.ts";
import { readSettings, registerSettings } from "./foundry/settings.ts";
import {
  bastionWindowDeps,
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

/** The Bastion windows, a tab per part. */
function createBastionWindowUi(
  env: StartEnv,
  openPresets: (regionUuid: string) => unknown,
) {
  return createBastionUi({
    hooks: env.hooks,
    applicationBase: liveConsoleUi().applicationBase,
    deps: bastionWindowDeps(env, openPresets),
    parts: [overviewPart, roomsPart],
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
  const bastionUi = createBastionWindowUi(env, openPresets);
  const openBastion = (uuid: string, tab?: string): boolean =>
    bastionUi.open(uuid, tab);
  return {
    rosterUi,
    openRoster,
    turnConsole,
    presetsUi,
    openPresets,
    bastionUi,
    openBastion,
  };
}

/** At `ready`: the module starts, then its windows follow changes. */
function ready(
  env: StartEnv,
  ui: ReturnType<typeof createUi>,
  gm: ReturnType<typeof liveGmChannel>,
): void {
  try {
    startModule(env, {
      openRoster: ui.openRoster,
      openPresets: ui.openPresets,
      openBastion: ui.openBastion,
      confirm: liveConfirm,
      browseActor: liveBrowseActor,
      ask: liveAsk,
    });
    ui.turnConsole.install();
    ui.rosterUi.install();
    ui.presetsUi.install();
    ui.bastionUi.install();
  } finally {
    // Requests that waited for the start run now, or fail on their own.
    gm.markStarted();
  }
}

Hooks.once("init", () => {
  registerSettings(game.settings);
  extendCompendiumIndex();
  const gm = liveGmChannel(logError);
  const env = liveStartEnv(logError, gm.ask);
  gm.install(gmActions(env), () => env.port.isActiveGM(), characterQueue);
  const ui = createUi(env);
  startEarly(env);
  installModule({
    game,
    hooks: Hooks,
    onError: logError,
    actions: createActions(() => ({
      ...turnDeps(env),
      isGM: env.isGM,
      isOwner: env.isOwner,
      openConsole: () => ui.turnConsole.open(),
      openRoster: ui.openRoster,
      openPresets: ui.openPresets,
      openBastion: ui.openBastion,
    })),
    onReady: () => {
      ready(env, ui, gm);
    },
  });
});
