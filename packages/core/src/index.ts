import "../styles/immersive-bastions.css";
import "./foundry/globals.ts";
import { createActions } from "./foundry/actions.ts";
import { createConsole, type ConsoleSetup } from "./foundry/console.ts";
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
import { servicesLoader } from "./foundry/gm-services-load.ts";
import type { EventAsk } from "./foundry/choice-buttons.ts";
import { lazyUse, loadFailure, type LazyUse } from "./foundry/lazy-load.ts";
import { createBastionUi } from "./foundry/bastion-ui.ts";
import { presetEnv } from "./foundry/presets.ts";
import { createPresetsUi } from "./foundry/presets-ui.ts";
import { readSettings, registerSettings } from "./foundry/settings.ts";
import { liveSlotTable } from "./foundry/slot-table-live.ts";
import { liveAdoption } from "./foundry/adoption-live.ts";
import { liveFacilityItems } from "./foundry/facility-items-live.ts";
import { liveCharmItems } from "./foundry/charm-items-live.ts";
import {
  bastionWindowDeps,
  characterQueue,
  consoleEnv,
  gmActions,
  runnerDeps,
  startEarly,
  startModule,
  turnDeps,
  type BastionWindowDeps,
  type StartEnv,
} from "./foundry/start.ts";
import { installModule } from "./install.ts";
import { logError } from "./log.ts";
import {
  REVERT_ACTION,
  revertAction,
  revertResult,
  revertUi,
  type RevertUi,
} from "./foundry/turn-undo-wiring.ts";

/** A chunk that failed to load, reported the same way for every window. */
type LoadFailed = (error: unknown) => void;

/** The GM's room presets windows. */
function createPresetsWindowUi(env: StartEnv, failed: LoadFailed) {
  return createPresetsUi({
    hooks: env.hooks,
    applicationBase: liveConsoleUi().applicationBase,
    isGM: env.isGM,
    deps: {
      env: presetEnv(env.port, env.presetSource, logError),
      automatic: () => readSettings(env.settings).applyPresets,
      confirm: liveConfirm,
    },
    load: async () =>
      (await import("./foundry/presets-window.ts")).createPresetsWindows,
    failed,
  });
}

/** The Bastion windows, a tab per part. */
function createBastionWindowUi(
  env: StartEnv,
  openPresets: (regionUuid: string) => unknown,
  failed: LoadFailed,
  eventAsk: LazyUse<EventAsk>,
) {
  return createBastionUi<BastionWindowDeps>({
    hooks: env.hooks,
    applicationBase: liveConsoleUi().applicationBase,
    deps: bastionWindowDeps(env, liveConfirm, openPresets, eventAsk),
    load: async () =>
      (await import("./foundry/bastion-window-chunk.ts")).bastionWindows,
    failed,
  });
}

/** The GM's Turn Console and its run window, each loaded on its first open. */
function createTurnConsole(setup: ConsoleSetup, failed: LoadFailed) {
  return createConsole({
    ...setup,
    load: {
      console: async () =>
        (await import("./foundry/console-window.ts")).createLiveConsoleWindow,
      run: async () =>
        (await import("./foundry/run-window.ts")).createRunWindow,
    },
    failed,
  });
}

/** The GM's own windows, each from a chunk of its own, with their openers. */
function createGmWindows(env: StartEnv, failed: LoadFailed) {
  return {
    openSlotTable: liveSlotTable(
      env,
      failed,
      async () =>
        (await import("./foundry/slot-table-window.ts")).createSlotTableWindow,
    ),
    openCharmItems: liveCharmItems(
      env,
      failed,
      async () =>
        (await import("./foundry/charm-items-window.ts"))
          .createCharmItemsWindow,
    ),
    openAdoption: liveAdoption(
      env,
      failed,
      async () =>
        (await import("./foundry/adoption-chunk.ts")).adoption.createWindow,
    ),
    openFacilityItems: liveFacilityItems(
      env,
      failed,
      async () =>
        (await import("./foundry/facility-items-window.ts"))
          .createFacilityItemsWindow,
    ),
  };
}

/** "Play through weeks": made before the requests, which ask if one runs. */
function createRun(env: StartEnv) {
  const live = liveRun();
  const runner = createRunner(runnerDeps(env, live));
  runner.install(env.hooks);
  return { runner, live };
}

/** The GM's requests; the undo asks whether a run is under way. */
function installGmRequests(
  env: StartEnv,
  gm: ReturnType<typeof liveGmChannel>,
  run: ReturnType<typeof createRun>,
) {
  const isRunning = () => run.runner.isRunning();
  gm.install(
    { ...gmActions(env), [REVERT_ACTION]: revertAction(env, isRunning) },
    () => env.port.isActiveGM(),
    characterQueue,
  );
  return revertUi(env, isRunning);
}

/** The windows: the run, the roster, the presets and the Turn Console. */
function createUi(
  env: StartEnv,
  eventAsk: LazyUse<EventAsk>,
  { runner, live }: ReturnType<typeof createRun>,
  revert: RevertUi,
) {
  const failed = loadFailure(env.port, logError);
  const presetsUi = createPresetsWindowUi(env, failed);
  const openPresets = (uuid: string): boolean => presetsUi.open(uuid);
  const bastionUi = createBastionWindowUi(env, openPresets, failed, eventAsk);
  const openBastion = (
    uuid: string,
    tab?: string,
    facilityId?: string,
  ): boolean => bastionUi.open(uuid, tab, facilityId);
  // The roster is the Bastion window's Staff tab.
  const openRoster = (uuid: string): boolean => bastionUi.open(uuid, "staff");
  const { openSlotTable, openCharmItems, openAdoption, openFacilityItems } =
    createGmWindows(env, failed);
  const setup = consoleEnv(
    env,
    liveConsoleUi(),
    { runner, live },
    openRoster,
    (uuid) => {
      bastionUi.open(uuid);
    },
    () => {
      openAdoption();
    },
  );
  const turnConsole = createTurnConsole(
    { ...setup, deps: { ...setup.deps, revert } },
    failed,
  );
  return {
    openRoster,
    turnConsole,
    presetsUi,
    openPresets,
    bastionUi,
    openBastion,
    openSlotTable,
    openCharmItems,
    openAdoption,
    openFacilityItems,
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
      openPresets: ui.openPresets,
      openBastion: ui.openBastion,
      // The middle of dnd5e's Bastion tab loads on the sheet's first render.
      sheetBastion: async () =>
        (await import("./foundry/sheet-bastion.ts")).sheetBastion,
      failed: loadFailure(env.port, logError),
      confirm: liveConfirm,
      browseActor: liveBrowseActor,
      ask: liveAsk,
    });
    ui.turnConsole.install();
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
  const services = servicesLoader(
    async () => (await import("./foundry/gm-services.ts")).gmServices,
  );
  // M6's player dialogs load on first use (docs/PLAN.md 8.6).
  const env = liveStartEnv(
    logError,
    gm.ask,
    services,
    async () => (await import("./foundry/outcome-ask.ts")).outcomeAsk,
    // The adoption wizard, GM-only, loads on demand (docs/PLAN.md 8.10).
    async () => (await import("./foundry/adoption-chunk.ts")).adoption,
    // The schema migration, only for a world with old bastions (9).
    async () => (await import("./foundry/migration.ts")).migrateBastions,
    // Called only once the run below exists: events are held after start.
    (uuid, kind, post) => run.runner.holdInRun(uuid, kind, post),
  );
  const run = createRun(env);
  const revert = installGmRequests(env, gm, run);
  // Event choices' dialogs load on the first click (docs/PLAN.md 8.7).
  const eventAsk = lazyUse(
    async () => (await import("./foundry/event-ask.ts")).eventAsk,
    loadFailure(env.port, logError),
    logError,
  );
  const ui = createUi(env, eventAsk, run, revert);
  startEarly(env, eventAsk, () => {
    ui.openAdoption();
  });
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
      openSlotTable: ui.openSlotTable,
      openCharmItems: ui.openCharmItems,
      openAdoption: ui.openAdoption,
      openFacilityItems: ui.openFacilityItems,
      revert: async (uuid) => revertResult(await revert.undo(uuid)),
    })),
    onReady: () => {
      ready(env, ui, gm);
    },
  });
});
