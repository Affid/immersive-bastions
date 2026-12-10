import { addAdoptButton } from "./adopt-card.ts";
import type { MagicCategory } from "../domain/caps.ts";
import {
  indexTables,
  resolveCategory,
  type CategoryItem,
} from "./categories.ts";
import { installChatCards, lockedCardData, tellOutcome } from "./chat.ts";
import { installTake } from "./storage-take.ts";
import { installCompletions, type CompletionDeps } from "./completions.ts";
import { addChoiceButtons, type EventAsk } from "./choice-buttons.ts";
import type { LazyUse } from "./lazy-load.ts";
import { choiceCloser, choiceDeps } from "./event-wiring.ts";
import { installMapOverlay } from "./map-overlay.ts";
import { installOrderHooks } from "./orders.ts";
import { installPresets, presetEnv } from "./presets.ts";
import { installRegionBinding } from "./region-binding.ts";
import type { PaymentDeps } from "./payments.ts";
import { turnLogHooks } from "./turn-log-wiring.ts";
import { installRecruitPicker, type PickDeps } from "./recruit-pick.ts";
import { outcomeHooks } from "./outcome-wiring.ts";
import {
  inTurn,
  meditationBeforeAdvance,
  studyBeforeAdvance,
} from "./meditation-wiring.ts";
import { trainingCard } from "./benefit-wiring.ts";
import { gmResearchCard } from "./research-wiring.ts";
import { installResearchAsk } from "./research-ask.ts";
import { installGardenAsk } from "./garden-ask.ts";
import { readyForRecruit, recruitDone } from "./recruits.ts";
import { chargeUpkeep } from "./upkeep.ts";
import { returnsBeforeAdvance, visitsBeforeAdvance } from "./visit-watch.ts";
import { installSheetControls } from "./sheet-controls.ts";
import type { SheetBastionChunk } from "./sheet-bastion.ts";
import { installRestDialog } from "./rest-dialog.ts";
import { restChoiceButtons } from "./rest-choose.ts";
import { installRestHook } from "./rest-wiring.ts";
import {
  closeBastionTurn,
  installTurnEngine,
  type TurnDeps,
} from "./turn-engine.ts";
import { readCategoryOverrides, readSettings } from "./settings.ts";
import {
  auditInQueue,
  characterQueue,
  paymentDeps,
  setStartedCategories,
  turnDeps,
  type CategoryOf,
  type StartEnv,
} from "./start-deps.ts";
import { listenForDocuments, setUp } from "./start-gm.ts";
import { tipWindowTitles } from "./window-title-tip.ts";

export {
  bastionWindowDeps,
  characterQueue,
  consoleEnv,
  rosterDeps,
  runnerDeps,
  turnDeps,
  type BastionDeps,
  type BastionWindowDeps,
  type StartEnv,
} from "./start-deps.ts";
export { gmActions } from "./start-gm.ts";

/**
 * What must listen before the chat log first draws its messages, which
 * happens before `ready`; called at `init`.
 */
export function startEarly(
  env: StartEnv,
  eventAsk?: LazyUse<EventAsk>,
  openAdoption?: () => void,
): void {
  tipWindowTitles(env.hooks);
  installChatCards(env.hooks, {
    ...paymentDeps(env),
    rerender: env.rerender,
    askGm: env.askGm,
    ...(openAdoption
      ? {
          adopt: (container: Element | null) => {
            addAdoptButton(container, openAdoption, env.port);
          },
        }
      : {}),
    choices: (container, message, character) => {
      addChoiceButtons(
        container,
        message,
        character,
        choiceDeps(env, eventAsk),
      );
    },
    research: gmResearchCard(env),
    training: trainingCard(env),
    restChoice: (container, message, character) => {
      restChoiceButtons(container, message, character, {
        port: env.port,
        askGm: env.askGm,
        isGM: env.isGM,
        canManage: (actor) => env.isGM() || env.isOwner(actor),
        onError: env.onError,
        ...(env.outcomeAsk ? { outcomeAsk: env.outcomeAsk } : {}),
      });
    },
  });
}

function categoryLookup(env: StartEnv): CategoryOf {
  let tables: ReadonlyMap<string, MagicCategory> = new Map();
  env
    .dmgTables()
    .then((data) => {
      tables = indexTables(data);
    })
    .catch(env.onError);
  return (item: CategoryItem) =>
    resolveCategory(item, {
      overrides: readCategoryOverrides(env.settings),
      tables,
    });
}

function completionDeps(env: StartEnv, turns: TurnDeps): CompletionDeps {
  const settings = () => readSettings(env.settings);
  return {
    port: env.port,
    isGM: env.isGM,
    audit: (actor) => auditInQueue(actor, env),
    settings,
    onError: env.onError,
    serial: characterQueue,
    onTurn: async (actor) => {
      await choiceCloser(
        env,
        settings,
        characterQueue,
      )(actor).catch(env.onError);
      await closeBastionTurn(actor, turns);
    },
    onAdvance: (actor, days) =>
      characterQueue(actor.uuid, () =>
        chargeUpkeep(actor, days, {
          ...paymentDeps(env),
          recipients: env.recipients,
        }),
      ),
    beforeAdvance: inTurn(
      visitsBeforeAdvance(env, characterQueue),
      returnsBeforeAdvance(env, characterQueue),
      meditationBeforeAdvance(env, characterQueue),
      studyBeforeAdvance(env, characterQueue),
    ),
    readyForRecruit: (facility) => readyForRecruit(facility, env.services),
    ...outcomeHooks(env),
    onRecruit: (facility) =>
      recruitDone(facility, {
        port: env.port,
        autoStaff: () => settings().autoStaff,
        services: env.services,
        recipients: env.recipients,
        turnOf: (bastion) => env.gmState.get(bastion.id).turn,
      }),
    turnLog: turnLogHooks(env, characterQueue),
    onLocked: async (facility, batch, entry) => {
      await env.port.createChatMessage(
        lockedCardData(facility, batch, entry, env),
      );
    },
  };
}

/** Windows the sheet can open, made before Foundry is ready. */
export interface StartUi {
  /** Opens a room's presets for a GM. */
  readonly openPresets?: (regionUuid: string) => unknown;
  /** Opens a character's Bastion window, on a tab and at a facility. */
  readonly openBastion?: (
    characterUuid: string,
    tab?: string,
    facilityId?: string,
  ) => unknown;
  /** The middle of dnd5e's Bastion tab, from its chunk (docs/PLAN.md 8.9). */
  readonly sheetBastion?: () => Promise<SheetBastionChunk>;
  /** A chunk that failed to load, reported to the user. */
  readonly failed?: (error: unknown) => void;
  /** Foundry's yes/no dialog. */
  readonly confirm?: PickDeps["confirm"];
  /** dnd5e's Compendium Browser in selection mode. */
  readonly browseActor?: PickDeps["browseActor"];
  /** A dialog with buttons and a count, for the War Room's recruits. */
  readonly ask?: PickDeps["ask"];
}

/** Orders and taking goods (players ask the GM's client), then the picker. */
function installRequests(
  env: StartEnv,
  payment: PaymentDeps,
  categoryOf: CategoryOf,
  ui: StartUi,
): void {
  installOrderHooks(env.hooks, {
    ...payment,
    categoryOf,
    askGm: env.askGm,
    gmOnline: env.gmOnline,
  });
  installTake(env.hooks, {
    port: env.port,
    isGM: env.isGM,
    askGm: env.askGm,
    tell: (answer, key) => tellOutcome(answer, key, env.port),
    onError: env.onError,
  });
  installRestHook(env);
  installRestDialog(env);
  // After the order vetoes: a refused order never reaches the picker.
  if (ui.confirm && ui.browseActor)
    installRecruitPicker(env.hooks, {
      port: env.port,
      onError: env.onError,
      confirm: ui.confirm,
      browseActor: ui.browseActor,
      ...(ui.ask ? { ask: ui.ask } : {}),
      // The Construct Forge's list (docs/PLAN-KHORVAIRE-ROOMS.md 4.2).
      ...(env.outcomeAsk ? { outcomeAsk: env.outcomeAsk } : {}),
    });
  // After the vetoes too: research at a lore room asks its note first,
  // and a Garden's Change order its new type.
  if (env.outcomeAsk) {
    const askDeps = {
      port: env.port,
      onError: env.onError,
      outcomeAsk: env.outcomeAsk,
    };
    installResearchAsk(env.hooks, askDeps);
    installGardenAsk(env.hooks, askDeps);
  }
}

/** Wires the module into dnd5e's bastion; called once Foundry is ready. */
export function startModule(env: StartEnv, ui: StartUi = {}): void {
  // Ready before the active GM needs it; players never fetch it.
  if (env.isGM()) env.services().catch(env.onError);
  const payment = paymentDeps(env);
  const turns = turnDeps(env);
  const categoryOf = categoryLookup(env);
  setStartedCategories(categoryOf);
  const completion = completionDeps(env, turns);
  installCompletions(env.bastion, env.hooks, completion);
  installRequests(env, payment, categoryOf, ui);
  installTurnEngine(env.hooks, turns);
  installSheetControls(env.hooks, {
    ...turns,
    isGM: env.isGM,
    canManage: payment.canManage,
    ...(ui.openBastion ? { openBastion: ui.openBastion } : {}),
    ...(ui.sheetBastion ? { load: ui.sheetBastion } : {}),
    ...(ui.failed ? { failed: ui.failed } : {}),
  });
  installRegionBinding(env.hooks, {
    port: env.port,
    visibility: () => payment.settings().overlayVisibility,
    isGM: env.isGM,
    onError: env.onError,
    ...(ui.openPresets ? { openPresets: ui.openPresets } : {}),
  });
  installMapOverlay(env.hooks, {
    port: env.port,
    visibility: () => payment.settings().overlayVisibility,
    isGM: env.isGM,
    isOwner: env.isOwner,
    canvas: env.canvas,
    pixi: env.pixi,
    onError: env.onError,
    ...(ui.openBastion ? { openBastion: ui.openBastion } : {}),
  });
  listenForDocuments(env);
  const presets = installPresets(env.hooks, {
    env: presetEnv(env.port, env.presetSource, env.onError),
    enabled: () => payment.settings().applyPresets,
  });
  if (env.port.isActiveGM()) {
    setUp(env, completion).catch(env.onError);
    presets.start();
  }
}
