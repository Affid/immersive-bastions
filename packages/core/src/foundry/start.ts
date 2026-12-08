import { MODULE_ID } from "../constants.ts";
import { ADOPT_ACTION, adoptAction } from "./adopt-action.ts";
import { adoptKit } from "./adopt-kit.ts";
import { addAdoptButton, meetBastions } from "./adopt-card.ts";
import { flag, FLAG } from "./flags.ts";
import type { AdoptionChunk } from "./adoption-chunk.ts";
import type { RunHold } from "./event-held.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { PRESENT } from "../domain/turn-mode.ts";
import {
  ensureBastionActor,
  ensureRoomContainer,
  findBastionActor,
  hasFacilities,
  syncOwnership,
} from "./bastion-actor.ts";
import {
  indexTables,
  resolveCategory,
  type CategoryItem,
  type TableData,
} from "./categories.ts";
import { installChatCards, lockedCardData, tellOutcome } from "./chat.ts";
import { installTake, takeAction, TAKE_ACTION } from "./storage-take.ts";
import { TAKE_COINS_ACTION, takeCoinsAction } from "./take-coins-wiring.ts";
import type { ConsoleSetup, ConsoleUi } from "./console.ts";
import type { LiveRun, Runner, RunnerDeps } from "./run-control.ts";
import { askWith } from "./run-ask.ts";
import {
  installCompletions,
  resumeDeliveries,
  type BastionApi,
  type CompletionDeps,
  type HookBus,
} from "./completions.ts";
import {
  addChoiceButtons,
  type ChoiceDeps,
  type EventAsk,
} from "./choice-buttons.ts";
import type { LazyUse } from "./lazy-load.ts";
import {
  choiceCloser,
  choiceDeps,
  EVENT_ANSWER_ACTION,
  eventAnswerAction,
  eventRoller,
  settleHooks,
} from "./event-wiring.ts";
import { installFolderWatch } from "./folder-watch.ts";
import { onFacilityDeleted, syncStaffOwnership } from "./lifecycle.ts";
import { installMapOverlay, type OverlayDeps } from "./map-overlay.ts";
import { installOrderHooks, orderSettled } from "./orders.ts";
import { installPresets, presetEnv, type PresetSource } from "./presets.ts";
import { linkedRegions } from "./preset-docs.ts";
import type { RoomsDeps } from "./bastion-rooms.ts";
import type { SummaryDeps } from "./bastion-overview.ts";
import type { HistoryDeps } from "./bastion-history.ts";
import { readBastionState } from "./bastion-summary.ts";
import type { SpellPicker } from "./circle-ask.ts";
import type { RosterWindowDeps } from "./roster-panel.ts";
import { installRegionBinding } from "./region-binding.ts";
import type { PaymentDeps } from "./payments.ts";
import type { FoundryPort } from "./port.ts";
import { repairRooms } from "./repair.ts";
import { turnLogHooks } from "./turn-log-wiring.ts";
import type { GmStateStore, WritableSettings } from "./gm-state.ts";
import { craftRememberer } from "./craft-remember.ts";
import type { GmAction } from "./gm-handlers.ts";
import type { LoadServices } from "./gm-services-load.ts";
import { recordAction, RECORD_ACTION } from "./gm-record.ts";
import {
  depositAction,
  DEPOSIT_ACTION,
  settleAction,
  SETTLE_ACTION,
} from "./gm-settle.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { CostLookups } from "./order-facts.ts";
import { HOLD_ACTION } from "./hold-card.ts";
import { bastionToMigrate } from "./migration-check.ts";
import type { migrateBastions } from "./migration.ts";
import {
  MAINTAIN_ACTION,
  maintainAction,
  PRESENCE_ACTION,
  presenceAction,
} from "./gm-turns.ts";
import { auditBastion, holdAction, type AuditDeps } from "./order-audit.ts";
import { createSerializer, type Serializer } from "./serial.ts";
import { widenMenagerie } from "./creatures.ts";
import { installRecruitPicker, type PickDeps } from "./recruit-pick.ts";
import { outcomeHooks } from "./outcome-wiring.ts";
import { inTurn, meditationBeforeAdvance } from "./meditation-wiring.ts";
import {
  BENEFIT_ACTION,
  benefitAction,
  trainingCard,
} from "./benefit-wiring.ts";
import {
  gmResearchCard,
  gmResearchWire,
  RESEARCH_ACTION,
  researchAction,
} from "./research-wiring.ts";
import { installResearchAsk, type OutcomeAsk } from "./research-ask.ts";
import { installGardenAsk } from "./garden-ask.ts";
import { readyForRecruit, recruitDone } from "./recruits.ts";
import { staffFacility } from "./staff.ts";
import { STAFF_ADD_ACTION, staffAddAction } from "./staff-add-action.ts";
import { chargeUpkeep } from "./upkeep.ts";
import {
  CIRCLE_CAST_ACTION,
  circleCastAction,
  visitsBeforeAdvance,
} from "./visit-watch.ts";
import { installSheetControls } from "./sheet-controls.ts";
import type { SheetBastionChunk } from "./sheet-bastion.ts";
import { onStaffDeparted, type RosterDeps } from "./roster.ts";
import { installSlotWatch } from "./slot-watch.ts";
import { installStorehouseWatch } from "./storehouse-watch.ts";
import { installRestItemWatch } from "./rest-items-watch.ts";
import { installRestDialog } from "./rest-dialog.ts";
import { riteRecorder } from "./rite-record.ts";
import { restChoiceButtons } from "./rest-choose.ts";
import { installRestHook, REST_ACTION, restAction } from "./rest-wiring.ts";
import { ORDER_CHANGE_ACTION } from "./order-change-name.ts";
import { lockBeforeAdvance, orderChangeAction } from "./order-change-wiring.ts";
import {
  closeBastionTurn,
  installTurnEngine,
  lockMaintainTurn,
  presenceOf,
  sweepPendingEvents,
  type TurnDeps,
} from "./turn-engine.ts";
import { readCategoryOverrides, readSettings } from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type FacilityItem,
  type ItemDocument,
} from "./types.ts";

/** What the running Foundry and dnd5e give the module. */
export interface StartEnv {
  readonly port: FoundryPort;
  readonly hooks: HookBus;
  readonly bastion: BastionApi;
  readonly settings: WritableSettings;
  readonly messages: () => readonly ChatMessageDocument[];
  readonly isGM: () => boolean;
  readonly isOwner: (actor: ActorDocument) => boolean;
  readonly rerender: (message: ChatMessageDocument) => void;
  /** The DMG module's tables compendium, when installed. */
  readonly dmgTables: () => Promise<readonly TableData[]>;
  readonly canvas: OverlayDeps["canvas"];
  readonly pixi: OverlayDeps["pixi"];
  /** What only the GM decides about each bastion (a world setting). */
  readonly gmState: GmStateStore;
  readonly canUserManage: (userId: string, character: ActorDocument) => boolean;
  /** Whether an active GM is connected. */
  readonly gmOnline: () => boolean;
  /** The character's owners and the GMs, for whispers. */
  readonly recipients: (character: ActorDocument) => readonly string[];
  /** Asks the active GM's client to run an action (gm-request.ts). */
  readonly askGm: (action: string, payload: unknown) => Promise<GmAnswer>;
  /** dnd5e's numbers for pricing orders on the GM's client. */
  readonly costLookups: CostLookups;
  /** The GM users, for cards only they see. */
  readonly gmIds: () => readonly string[];
  /** Scenes, batches and the canvas selection, for room presets. */
  readonly presetSource: PresetSource;
  /** GM-only work, from a chunk only a GM's client loads. */
  readonly services: LoadServices;
  /** "Play through weeks" takes the events held while it plays. */
  readonly runHold?: RunHold;
  /** The player's outcome dialogs, from a chunk loaded on first use. */
  readonly outcomeAsk?: () => Promise<OutcomeAsk>;
  /** The adoption wizard, from a chunk only GMs' clients load (8.10). */
  readonly adoption?: () => Promise<AdoptionChunk>;
  /** The schema migration, loaded only when a bastion needs it (9). */
  readonly migration?: () => Promise<typeof migrateBastions>;
  readonly onError: (error: unknown) => void;
}

function paymentDeps(env: StartEnv): PaymentDeps {
  return {
    port: env.port,
    settings: () => readSettings(env.settings),
    messages: env.messages,
    isGM: env.isGM,
    canManage: (character) => env.isGM() || env.isOwner(character),
    onError: env.onError,
  };
}

/**
 * One queue per character, keyed by its uuid, for everything that writes
 * its bastion's books on the GM's client: requests, deliveries, facility
 * removal, upkeep and the check before an advance. A task in it must
 * never wait on another task in it under the same key (deliveries started
 * inside an advance run on their own, without being awaited).
 */
export const characterQueue: Serializer = createSerializer();

/**
 * One queue per bastion for its turn work, shared by every caller. It
 * must stay apart from `characterQueue`: Maintain runs inside a request,
 * which already holds the character's place there, and waits on this one.
 */
const turnQueue: Serializer = createSerializer();

/** The turn engine's dependencies; also behind the module's api. */
export function turnDeps(env: StartEnv): TurnDeps {
  const settings = () => readSettings(env.settings);
  return {
    port: env.port,
    settings,
    onError: env.onError,
    rollEvent: eventRoller(env, settings),
    gm: env.gmState,
    serial: turnQueue,
    isGM: env.isGM,
    canManage: (character) => env.isGM() || env.isOwner(character),
    canUserManage: env.canUserManage,
    recipients: env.recipients,
    askGm: env.askGm,
  };
}

/** The roster's dependencies: who may move staff, and where owners are. */
export function rosterDeps(env: StartEnv): RosterDeps {
  return {
    port: env.port,
    isGM: env.isGM,
    canManage: (character) => env.isGM() || env.isOwner(character),
    presence: (character) => {
      const bastion = findBastionActor(character, env.port);
      return bastion ? presenceOf(bastion, { gm: env.gmState }) : PRESENT;
    },
    gmOnline: env.gmOnline,
    userOwns: (actor, userId) => env.canUserManage(userId, actor),
  };
}

/** What a run needs: the turn engine's, and dnd5e's turn and clock. */
export function runnerDeps(env: StartEnv, live: LiveRun): RunnerDeps {
  return {
    ...turnDeps(env),
    settled: orderSettled,
    calendar: live.calendar,
    advanceFacilities: (actor, options) =>
      env.bastion.advanceAllFacilities(actor, options),
    advanceClock: live.advanceClock,
    recordTurn: live.recordTurn,
    delay: live.delay,
    settleChoices: async (characters, before) =>
      (await env.services()).runChoices(characters, before, {
        ...choiceDeps(env),
        choose: live.choose,
      }),
  };
}

/** What the Turn Console needs: the forecast's reads and dnd5e's turn. */
export function consoleEnv(
  env: StartEnv,
  ui: ConsoleUi,
  run?: { readonly runner: Runner; readonly live: LiveRun },
  openRoster?: (characterUuid: string) => void,
  openBastion?: (characterUuid: string) => void,
  openAdoption?: () => void,
): ConsoleSetup {
  const settings = () => readSettings(env.settings);
  const l = (key: string, data?: Readonly<Record<string, string>>) =>
    env.port.localize(key, data);
  return {
    hooks: env.hooks,
    isGM: env.isGM,
    ui,
    deps: {
      port: env.port,
      settings,
      gm: env.gmState,
      advance: () => env.bastion.confirmAdvance?.() ?? Promise.resolve(false),
      onError: env.onError,
      ...(openRoster ? { openRoster } : {}),
      ...(openBastion ? { openBastion } : {}),
      ...(openAdoption ? { openAdoption } : {}),
      wireResearch: gmResearchWire(env),
      choices: choiceDeps(env),
    },
    ...(run
      ? {
          run: {
            port: env.port,
            settings,
            gm: env.gmState,
            runner: run.runner,
            calendar: run.live.calendar,
            ask: askWith(run.live.choose, l),
            onError: env.onError,
          },
        }
      : {}),
  };
}

/**
 * What must listen before the chat log first draws its messages, which
 * happens before `ready`; called at `init`.
 */
export function startEarly(
  env: StartEnv,
  eventAsk?: LazyUse<EventAsk>,
  openAdoption?: () => void,
): void {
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

async function onFacilityCreated(
  item: ItemDocument,
  env: StartEnv,
): Promise<void> {
  const character = item.parent;
  if (!isFacility(item) || character?.type !== "character") return;
  const bastion = await ensureBastionActor(character, env.port);
  await ensureRoomContainer(bastion, item);
  await widenMenagerie(item);
  if (readSettings(env.settings).autoStaff)
    await staffFacility(character, item, env.port);
}

const neverStaffed = (item: FacilityItem): boolean =>
  flag(item, FLAG.staffed) !== true &&
  (item.system.hirelings?.value.length ?? 0) === 0;

/**
 * Staffs, at login, a facility never filled (built while no GM was on);
 * a place freed later stays free for the owner (setting).
 */
async function staffAll(
  characters: readonly ActorDocument[],
  env: StartEnv,
): Promise<void> {
  if (!readSettings(env.settings).autoStaff) return;
  for (const character of characters)
    for (const item of character.items.filter(isFacility) as FacilityItem[])
      if (neverStaffed(item)) await staffFacility(character, item, env.port);
}

/**
 * Brings old bastions up to the current schema, and returns the characters
 * the rest of the start may handle: a bastion still at schema 1 (its
 * migration failed, or couldn't load) waits for the next login.
 */
async function migrate(
  characters: readonly ActorDocument[],
  env: StartEnv,
): Promise<readonly ActorDocument[]> {
  const old = (c: ActorDocument): boolean => !!bastionToMigrate(c, env.port);
  if (!characters.some(old)) return characters;
  try {
    const deps = { port: env.port, gmIds: env.gmIds, onError: env.onError };
    if (env.migration) await (await env.migration())(characters, deps);
  } catch (error: unknown) {
    env.onError(error);
  }
  return characters.filter((c) => !old(c));
}

/** The active GM's work at startup: bastion actors, then interrupted work. */
async function setUp(env: StartEnv, completion: CompletionDeps): Promise<void> {
  // Before anything reads the bastions: schema 1 data moves first, and
  // schema 1 bastions, which players owned, become trusted ones.
  const characters = await migrate(
    env.port.characters().filter(hasFacilities),
    env,
  );
  // A bastion made now is a first meeting: dnd5e ran it without the module.
  const met = characters.filter((c) => !findBastionActor(c, env.port));
  for (const character of characters)
    await ensureBastionActor(character, env.port).catch(env.onError);
  await resumeDeliveries(characters, completion);
  await repairRooms(characters, paymentDeps(env));
  // One character's failed check stops none of the others.
  for (const character of characters)
    await auditInQueue(character, env, met.includes(character)).catch(
      env.onError,
    );
  // Before anything else can fail: those quiet holds need their card.
  await meetBastions(met, env).catch(env.onError);
  await sweepPendingEvents(characters, turnDeps(env));
  for (const character of characters)
    for (const item of character.items.filter(isFacility))
      await widenMenagerie(item as FacilityItem);
  await staffAll(characters, env);
  if (characters.length === 0) return;
  const services = await env.services();
  await services.raiseAllStorehouses(characters, env.onError);
  // Last: the actors made above were filed as they were made.
  await services.fileAll(characters, env.port, env.onError);
}

function categoryLookup(
  env: StartEnv,
): (item: CategoryItem) => MagicCategory | undefined {
  let tables: ReadonlyMap<string, MagicCategory> = new Map();
  env
    .dmgTables()
    .then((data) => {
      tables = indexTables(data);
    })
    .catch(env.onError);
  return (item) =>
    resolveCategory(item, {
      overrides: readCategoryOverrides(env.settings),
      tables,
    });
}

function listenForDocuments(env: StartEnv): void {
  const { port, hooks, onError } = env;
  hooks.on("createItem", (item: ItemDocument) => {
    if (port.isActiveGM()) onFacilityCreated(item, env).catch(onError);
  });
  hooks.on(
    "updateActor",
    (actor: ActorDocument, changes: { ownership?: unknown }) => {
      if (changes.ownership === undefined || actor.type !== "character") return;
      if (!port.isActiveGM()) return;
      syncOwnership(actor, port).catch(onError);
      syncStaffOwnership(actor, port.staffOf(actor)).catch(onError);
    },
  );
  hooks.on(
    "updateActor",
    (actor: ActorDocument, changes: object, _o: unknown, userId: string) => {
      onStaffDeparted(actor, changes, userId, rosterDeps(env)).catch(onError);
    },
  );
  hooks.on("deleteItem", (item: ItemDocument) => {
    const character = item.parent;
    if (
      !isFacility(item) ||
      character?.type !== "character" ||
      !port.isActiveGM()
    )
      return;
    // Same queue as this character's deliveries, so they can't overlap.
    characterQueue(character.uuid, () =>
      onFacilityDeleted(character, item, port),
    ).catch(onError);
  });
  installSlotWatch({ ...env, serial: characterQueue });
  installStorehouseWatch({ ...env, serial: characterQueue });
  installRestItemWatch(env);
  installFolderWatch(env);
}

function completionDeps(env: StartEnv, turns: TurnDeps): CompletionDeps {
  const settings = () => readSettings(env.settings);
  return {
    port: env.port,
    isGM: env.isGM,
    audit: (actor) => auditInQueue(actor, env, false, true),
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
      meditationBeforeAdvance(env, characterQueue),
    ),
    readyForRecruit: (facility) => readyForRecruit(facility, env.services),
    ...outcomeHooks(env),
    onRecruit: (facility) =>
      recruitDone(facility, {
        port: env.port,
        autoStaff: () => settings().autoStaff,
        services: env.services,
        recipients: env.recipients,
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

/** The crafting categories, made when the module starts. */
let startedCategories:
  ((item: CategoryItem) => MagicCategory | undefined) | undefined;

/** What every tab of the Bastion window needs. */
export type BastionDeps = RoomsDeps &
  RosterWindowDeps &
  SummaryDeps &
  HistoryDeps &
  Pick<ChoiceDeps, "eventAsk"> & {
    /** Wires the GM's research buttons (docs/PLAN.md 8.6). */
    readonly wireResearch?: (root: ParentNode) => void;
  };

/** What the entry gives the Bastion window; its chunk adds the spell picker. */
export type BastionWindowDeps = Omit<BastionDeps, keyof SpellPicker>;

/** What the Bastion window's tabs need, past the module's start. */
export function bastionWindowDeps(
  env: StartEnv,
  confirm: RosterWindowDeps["confirm"],
  openPresets?: (regionUuid: string) => unknown,
  eventAsk?: LazyUse<EventAsk>,
): BastionWindowDeps {
  return {
    ...turnDeps(env),
    ...rosterDeps(env),
    confirm,
    categoryOf: (item) => startedCategories?.(item),
    boundRegions: (uuid) => linkedRegions(env.presetSource.scenes(), uuid),
    ...(openPresets ? { openPresets } : {}),
    ...(eventAsk ? { eventAsk } : {}),
    ...(env.outcomeAsk ? { outcomeAsk: env.outcomeAsk } : {}),
    wireResearch: gmResearchWire(env),
    bastionState: (character) => readBastionState(character, turnDeps(env)),
  };
}

/** What the check before each advance reads and who it tells. */
function auditDeps(env: StartEnv): AuditDeps {
  return {
    port: env.port,
    settings: () => readSettings(env.settings),
    lookups: env.costLookups,
    categoryOf: (item) => startedCategories?.(item),
    gmIds: env.gmIds,
    onError: env.onError,
    rites: riteRecorder(env),
    remember: craftRememberer(env.settings, () => {
      env.port.notify(
        "warn",
        env.port.localize(`${MODULE_ID}.holds.rememberFull`),
      );
    }),
  };
}

/** The check of a character's rooms, after its requests in the queue. */
function auditInQueue(
  character: ActorDocument,
  env: StartEnv,
  quiet = false,
  lock = false,
): Promise<void> {
  return characterQueue(character.uuid, async () => {
    await auditBastion(character, { ...auditDeps(env), quiet });
    // Before an advance (PLAN-PLAY-FIXES.md 6).
    if (lock) await lockBeforeAdvance(character, env);
  });
}

/** The adoption wizard's Apply, when its chunk can be loaded (8.10). */
function adoptionActions(env: StartEnv): Readonly<Record<string, GmAction>> {
  const adoption = env.adoption;
  if (!adoption) return {};
  return {
    [ADOPT_ACTION]: adoptAction(async () => (await adoption()).apply, {
      ...auditDeps(env),
      messages: env.messages,
      canUserManage: env.canUserManage,
      kit: adoptKit,
    }),
  };
}

/**
 * What the GM's client does on request (docs/PLAN.md 9). Registered in
 * `init`; requests wait for the module to start before they run, then
 * run in `characterQueue` under the character's uuid.
 */
export function gmActions(env: StartEnv): Readonly<Record<string, GmAction>> {
  const settings = () => readSettings(env.settings);
  const settle = {
    ...paymentDeps(env),
    userOwns: env.canUserManage,
    ...settleHooks(env, settings),
  };
  const turnsAsGm = { ...turnDeps(env), userOwns: env.canUserManage };
  return {
    ...adoptionActions(env),
    [HOLD_ACTION]: holdAction(auditDeps(env)),
    [MAINTAIN_ACTION]: maintainAction(turnsAsGm),
    [TAKE_ACTION]: takeAction({
      port: env.port,
      settings: () => readSettings(env.settings),
      userOwns: env.canUserManage,
    }),
    [PRESENCE_ACTION]: presenceAction(turnsAsGm),
    [RECORD_ACTION]: recordAction({
      ...paymentDeps(env),
      lookups: env.costLookups,
      categoryOf: (item) => startedCategories?.(item),
      userOwns: env.canUserManage,
      message: (id) => env.messages().find((m) => m.id === id),
      rites: riteRecorder(env),
      gmIds: env.gmIds,
      turnOf: (bastion) => env.gmState.get(bastion.id).turn,
    }),
    [SETTLE_ACTION]: settleAction(settle),
    [DEPOSIT_ACTION]: depositAction(settle),
    [TAKE_COINS_ACTION]: takeCoinsAction({ ...settle, services: env.services }),
    [CIRCLE_CAST_ACTION]: circleCastAction({
      ...settle,
      recipients: env.recipients,
      services: env.services,
    }),
    [EVENT_ANSWER_ACTION]: eventAnswerAction(
      { ...env, userOwns: env.canUserManage },
      settings,
    ),
    [RESEARCH_ACTION]: researchAction({ ...env, userOwns: env.canUserManage }),
    [BENEFIT_ACTION]: benefitAction({ ...env, userOwns: env.canUserManage }),
    [REST_ACTION]: restAction({ ...env, userOwns: env.canUserManage }),
    [STAFF_ADD_ACTION]: staffAddAction({ ...env, userOwns: env.canUserManage }),
    [ORDER_CHANGE_ACTION]: orderChangeAction({
      ...env,
      ...turnsAsGm,
      lockMaintain: (character) => lockMaintainTurn(character, turnsAsGm),
    }),
  };
}

/** Orders and taking goods (players ask the GM's client), then the picker. */
function installRequests(
  env: StartEnv,
  payment: PaymentDeps,
  categoryOf: (item: CategoryItem) => MagicCategory | undefined,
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
  startedCategories = categoryOf;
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
