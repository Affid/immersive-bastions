import type { EventKind } from "../domain/events.ts";
import type { Presence } from "../domain/turn-mode.ts";
import { roomModels, type RoomModel, type SceneDocument } from "./rooms.ts";
import { askMaintain, askPresence } from "./gm-turns.ts";
import type { MaintainOutcome, TurnDeps } from "./turn-engine.ts";
import type { ActorDocument } from "./types.ts";

/** What macros and other modules can ask of the module. */
export interface BastionActions {
  /** The character issues Maintain for this turn. */
  /**
   * Maintain's outcome, "no-character", or why the GM's client couldn't
   * be asked (e.g. "no-gm").
   */
  maintain(
    characterUuid: string,
  ): Promise<MaintainOutcome | "no-character" | (string & {})>;
  /** Owner or GM; out of commission is the GM's alone. */
  setPresence(
    characterUuid: string,
    presence: Partial<Presence>,
  ): Promise<boolean>;
  /** GM only: rolls the character's Bastion Events now. */
  rollEvent(characterUuid: string): Promise<EventKind | undefined>;
  /** The rooms of a scene and what each shows, as the map overlay does. */
  rooms(sceneUuid: string): readonly RoomModel[];
  /** GM only: opens the Turn Console; false when it can't open. */
  console(): boolean;
  /** Owner or GM: opens the character's roster; false when it can't open. */
  roster(characterUuid: string): boolean;
  /** GM only: opens a room's presets by its region; false when it can't open. */
  presets(regionUuid: string): boolean;
  /**
   * Owner or GM: opens the character's Bastion window, on a tab
   * ("overview", "facilities", "storage", "plan", "staff", "ledger",
   * "history", "guide"; "rooms" still names Facilities) if one is named.
   */
  open(characterUuid: string, tab?: string): boolean;
  /** GM only: opens the slot table; false when it can't open. */
  slotTable(): boolean;
  /** GM only: opens the charm items; false when it can't open. */
  charmItems(): boolean;
  /** GM only: opens the adoption wizard; false when it can't open. */
  adopt(): boolean;
  /** GM only: opens the facility maker; false when it can't open. */
  facilityItems(): boolean;
  /**
   * GM only: undoes the character's last bastion turn, with no preview
   * (docs/PLAN-REVERT.md 3.9): "reverted", "changed" or why not.
   */
  revert(characterUuid: string): Promise<string>;
}

export interface ActionDeps extends TurnDeps {
  readonly isOwner: (actor: ActorDocument) => boolean;
  /** Opens the Turn Console for a GM; absent before it's set up. */
  readonly openConsole?: () => boolean;
  /** Opens a character's roster for its owner or a GM. */
  readonly openRoster?: (characterUuid: string) => boolean;
  /** Opens a room's presets for a GM. */
  readonly openPresets?: (regionUuid: string) => boolean;
  /** Opens a character's Bastion window for its owner or a GM. */
  readonly openBastion?: (characterUuid: string, tab?: string) => boolean;
  /** Opens the slot table for a GM. */
  readonly openSlotTable?: () => boolean;
  /** Opens the charm items for a GM. */
  readonly openCharmItems?: () => boolean;
  /** Opens the adoption wizard for a GM. */
  readonly openAdoption?: () => boolean;
  /** Opens the facility maker for a GM. */
  readonly openFacilityItems?: () => boolean;
  /** Asks the active GM's client to undo a character's last turn. */
  readonly revert?: (characterUuid: string) => Promise<string>;
}

function characterFrom(
  uuid: string,
  deps: ActionDeps,
): ActorDocument | undefined {
  const found = deps.port.fromUuidSync(uuid) as { type?: unknown } | undefined;
  return found?.type === "character" ? (found as ActorDocument) : undefined;
}

export function createActions(deps: () => ActionDeps): BastionActions {
  return Object.freeze({
    maintain: async (uuid: string) => {
      const character = characterFrom(uuid, deps());
      return character ? askMaintain(character, deps()) : "no-character";
    },
    setPresence: async (uuid: string, presence: Partial<Presence>) => {
      const character = characterFrom(uuid, deps());
      return character ? askPresence(character, presence, deps()) : false;
    },
    rollEvent: async (uuid: string) => {
      const d = deps();
      const character = characterFrom(uuid, d);
      if (!character || !d.isGM()) return undefined;
      return d.rollEvent(character) as Promise<EventKind | undefined>;
    },
    rooms: (sceneUuid: string) => {
      const d = deps();
      const scene = d.port.fromUuidSync(sceneUuid) as SceneDocument | undefined;
      if (!scene?.regions) return [];
      // Only what this user may see, as the map shows it.
      return roomModels(scene, {
        port: d.port,
        visibility: () => d.settings().overlayVisibility,
        isGM: d.isGM,
        isOwner: d.isOwner,
      }).filter((room) => room.visible);
    },
    console: () => deps().openConsole?.() ?? false,
    roster: (uuid: string) => deps().openRoster?.(uuid) ?? false,
    presets: (uuid: string) => deps().openPresets?.(uuid) ?? false,
    open: (uuid: string, tab?: string) =>
      deps().openBastion?.(uuid, tab) ?? false,
    slotTable: () => deps().openSlotTable?.() ?? false,
    charmItems: () => deps().openCharmItems?.() ?? false,
    adopt: () => deps().openAdoption?.() ?? false,
    facilityItems: () => deps().openFacilityItems?.() ?? false,
    revert: async (uuid: string) => {
      const d = deps();
      if (!d.isGM()) return "forbidden";
      if (!characterFrom(uuid, d)) return "no-character";
      return d.revert ? d.revert(uuid) : "failed";
    },
  });
}
