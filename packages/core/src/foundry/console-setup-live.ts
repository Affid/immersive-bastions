import { MODULE_ID } from "../constants.ts";
import type { SetupFix } from "../domain/setup-check.ts";
import {
  readSetupFacts,
  type ConsoleSetupDeps,
  type PackFacts,
  type SetupSource,
} from "./console-setup.ts";
import { FACILITY_ITEMS_MENU } from "./facility-items-live.ts";
import type { FoundryPort } from "./port.ts";
import type { ModuleSettings } from "./settings.ts";
import { SETUP_DONE_SETTING } from "./setup-setting.ts";

/**
 * The setup checklist over the running Foundry and dnd5e (docs/PLAN.md
 * 8.1), in the console's chunk: what it reads, and its fixes, which open
 * dnd5e's and Foundry's own windows and change only the module's settings.
 */

const DMG_ID = "dnd-dungeon-masters-guide";
/** Ownership levels that let a player open a compendium's items. */
const OPEN_LEVELS: readonly unknown[] = ["OBSERVER", "OWNER"];

interface Renderable {
  render(options: object): unknown;
}

interface PackLike {
  readonly documentName?: unknown;
  readonly title?: unknown;
  readonly metadata?: { packageName?: unknown; packageType?: unknown };
  readonly ownership?: Readonly<Record<string, unknown>>;
  readonly index?: Iterable<{ readonly type?: unknown }>;
}

interface SettingsSheet extends Renderable {
  changeTab?(tab: string, group: string): void;
}

interface SetupGlobals {
  game: {
    settings: {
      get(namespace: string, key: string): unknown;
      set(namespace: string, key: string, value: unknown): Promise<unknown>;
      menus: { get(key: string): { type?: new () => Renderable } | undefined };
      sheet?: SettingsSheet;
    };
    packs: Iterable<PackLike>;
    items: Iterable<{ readonly type?: unknown }>;
    modules: {
      get(id: string): { active?: boolean; title?: string } | undefined;
    };
    system?: { title?: string };
  };
  dnd5e?: {
    applications?: {
      settings?: {
        CompendiumBrowserSettingsConfig?: {
          isSourceEnabled?(pack: PackLike): boolean;
        };
      };
    };
  };
  foundry: {
    applications: {
      sidebar?: { apps?: { ModuleManagement?: new () => Renderable } };
    };
  };
  CONFIG: {
    Item: { documentClass: { createDialog(data: object): Promise<unknown> } };
  };
}

const g = (): SetupGlobals => globalThis as unknown as SetupGlobals;

const enabled = (namespace: string, key: string): boolean =>
  (g().game.settings.get(namespace, key) as { enabled?: unknown } | undefined)
    ?.enabled === true;

function packageTitle(pack: PackLike): string | undefined {
  const { packageName, packageType } = pack.metadata ?? {};
  if (packageType === "system") return g().game.system?.title;
  if (packageType !== "module" || typeof packageName !== "string")
    return undefined;
  return g().game.modules.get(packageName)?.title;
}

function packFacts(pack: PackLike): PackFacts {
  const title = typeof pack.title === "string" ? pack.title : "";
  const owner = packageTitle(pack);
  const browser =
    g().dnd5e?.applications?.settings?.CompendiumBrowserSettingsConfig;
  return {
    name: owner ? `${owner}: ${title}` : title,
    facilities: [...(pack.index ?? [])].some((e) => e.type === "facility"),
    browsed: browser?.isSourceEnabled?.(pack) ?? true,
    playersOpen: OPEN_LEVELS.includes(pack.ownership?.PLAYER),
  };
}

function liveSource(
  port: FoundryPort,
  settings: () => ModuleSettings,
): SetupSource {
  return {
    bastionsOn: () => enabled("dnd5e", "bastionConfiguration"),
    calendar: () => enabled("dnd5e", "calendarConfig"),
    turnDays: () => port.turnDays(),
    itemPacks: () =>
      [...g().game.packs]
        .filter((p) => p.documentName === "Item")
        .map(packFacts),
    worldFacilities: () =>
      [...g().game.items].some((i) => i.type === "facility"),
    dmgOff: () => g().game.modules.get(DMG_ID)?.active === false,
    eventTable: () => settings().eventTable,
    confirmEvents: () => settings().confirmEvents,
    tableName: async (uuid) => {
      const doc = (await port.fromUuid(uuid)) as {
        documentName?: unknown;
        name?: unknown;
      } | null;
      return doc?.documentName === "RollTable" ? String(doc.name) : undefined;
    },
  };
}

function openMenu(key: string): Promise<unknown> {
  const Menu = g().game.settings.menus.get(key)?.type;
  return Promise.resolve(Menu ? new Menu().render({ force: true }) : undefined);
}

async function openModuleSettings(): Promise<void> {
  const sheet = g().game.settings.sheet;
  await sheet?.render({ force: true });
  sheet?.changeTab?.(MODULE_ID, "categories");
}

const setModule = (key: string, value: unknown): Promise<unknown> =>
  g().game.settings.set(MODULE_ID, key, value);

const FIXES: Readonly<Record<SetupFix, () => Promise<unknown>>> = {
  bastionConfig: () => openMenu("dnd5e.bastionConfiguration"),
  calendarConfig: () => openMenu("dnd5e.calendarConfiguration"),
  packSources: () => openMenu("dnd5e.packSourceConfiguration"),
  manageModules: () => {
    const Manage = g().foundry.applications.sidebar?.apps?.ModuleManagement;
    return Promise.resolve(
      Manage ? new Manage().render({ force: true }) : undefined,
    );
  },
  createFacility: () =>
    g().CONFIG.Item.documentClass.createDialog({ type: "facility" }),
  // The facility maker's settings button opens it, loading its chunk.
  makeFacilities: () => openMenu(`${MODULE_ID}.${FACILITY_ITEMS_MENU}`),
  moduleSettings: openModuleSettings,
  ownRoll: () => setModule("eventTable", ""),
  confirmOff: () => setModule("confirmEvents", false),
  confirmOn: () => setModule("confirmEvents", true),
};

/** A character's sheet, opened on dnd5e's Bastion tab. */
async function openBastionTab(port: FoundryPort, uuid: string): Promise<void> {
  const actor = port.fromUuidSync(uuid) as
    { sheet?: SettingsSheet | null } | null | undefined;
  const sheet = actor?.sheet;
  await sheet?.render({ force: true });
  sheet?.changeTab?.("bastion", "primary");
}

/** The checklist's facts, Done and fixes, over the running Foundry. */
export function liveConsoleSetup(
  port: FoundryPort,
  settings: () => ModuleSettings,
): ConsoleSetupDeps {
  const source = liveSource(port, settings);
  return {
    facts: () => readSetupFacts(source),
    done: () => g().game.settings.get(MODULE_ID, SETUP_DONE_SETTING) === true,
    finish: () => setModule(SETUP_DONE_SETTING, true),
    fix: (fix) => FIXES[fix](),
    openSheet: (uuid) => openBastionTab(port, uuid),
  };
}
