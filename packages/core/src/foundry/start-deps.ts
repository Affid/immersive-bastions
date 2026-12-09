import { MODULE_ID } from "../constants.ts";
import type { AdoptionChunk } from "./adoption-chunk.ts";
import type { RunHold } from "./event-held.ts";
import type { MagicCategory } from "../domain/caps.ts";
import { PRESENT } from "../domain/turn-mode.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { CategoryItem, TableData } from "./categories.ts";
import type { ConsoleSetup, ConsoleUi } from "./console.ts";
import type { LiveRun, Runner, RunnerDeps } from "./run-control.ts";
import { askWith } from "./run-ask.ts";
import type { BastionApi, HookBus } from "./completions.ts";
import type { ChoiceDeps, EventAsk } from "./choice-buttons.ts";
import type { LazyUse } from "./lazy-load.ts";
import { choiceDeps, eventRoller } from "./event-wiring.ts";
import type { OverlayDeps } from "./map-overlay.ts";
import { orderSettled } from "./orders.ts";
import type { PresetSource } from "./presets.ts";
import { linkedRegions } from "./preset-docs.ts";
import type { RoomsDeps } from "./bastion-rooms.ts";
import type { SummaryDeps } from "./bastion-overview.ts";
import type { HistoryDeps } from "./bastion-history.ts";
import { readBastionState } from "./bastion-summary.ts";
import type { SpellPicker } from "./circle-ask.ts";
import type { RosterWindowDeps } from "./roster-panel.ts";
import type { PaymentDeps } from "./payments.ts";
import type { FoundryPort } from "./port.ts";
import type { GmStateStore, WritableSettings } from "./gm-state.ts";
import { craftRememberer } from "./craft-remember.ts";
import type { LoadServices } from "./gm-services-load.ts";
import type { GmAnswer } from "./gm-request.ts";
import type { CostLookups } from "./order-facts.ts";
import type { migrateBastions } from "./migration.ts";
import { auditBastion, type AuditDeps } from "./order-audit.ts";
import { createSerializer, type Serializer } from "./serial.ts";
import { gmResearchWire } from "./research-wiring.ts";
import type { OutcomeAsk } from "./research-ask.ts";
import type { RosterDeps } from "./roster.ts";
import { riteRecorder } from "./rite-record.ts";
import { presenceOf, type TurnDeps } from "./turn-engine.ts";
import { readSettings } from "./settings.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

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

/** A facility item's crafting category, when one is known. */
export type CategoryOf = (item: CategoryItem) => MagicCategory | undefined;

/** What payments need: settings, messages and who may manage a character. */
export function paymentDeps(env: StartEnv): PaymentDeps {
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

/** The crafting categories, made when the module starts. */
let startedCategories: CategoryOf | undefined;

/** Keeps the categories `startModule` made, for the readers below. */
export function setStartedCategories(lookup: CategoryOf): void {
  startedCategories = lookup;
}

/** An item's crafting category, once the module has started. */
export const categoryOfStarted: CategoryOf = (item) =>
  startedCategories?.(item);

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
    categoryOf: categoryOfStarted,
    boundRegions: (uuid) => linkedRegions(env.presetSource.scenes(), uuid),
    ...(openPresets ? { openPresets } : {}),
    ...(eventAsk ? { eventAsk } : {}),
    ...(env.outcomeAsk ? { outcomeAsk: env.outcomeAsk } : {}),
    wireResearch: gmResearchWire(env),
    bastionState: (character) => readBastionState(character, turnDeps(env)),
  };
}

/** What the check before each advance reads and who it tells. */
export function auditDeps(env: StartEnv): AuditDeps {
  return {
    port: env.port,
    settings: () => readSettings(env.settings),
    lookups: env.costLookups,
    categoryOf: categoryOfStarted,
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
export function auditInQueue(
  character: ActorDocument,
  env: StartEnv,
  quiet = false,
): Promise<void> {
  return characterQueue(character.uuid, () =>
    auditBastion(character, { ...auditDeps(env), quiet }),
  );
}
