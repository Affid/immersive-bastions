import type { TableData } from "./categories.ts";
import type { BastionApi, HookBus } from "./completions.ts";
import type { ConsoleUi } from "./console.ts";
import type { ButtonDocument } from "./console-button.ts";
import type { ApplicationBase } from "./console-window.ts";
import { livePort } from "./live-port.ts";
import type { SettingsStore } from "./settings.ts";
import { settingsGmState, type WritableSettings } from "./gm-state.ts";
import type { CanvasLike } from "./map-overlay.ts";
import type { StartEnv } from "./start.ts";
import type { ActorDocument, ChatMessageDocument } from "./types.ts";

const DMG_TABLES = "dnd-dungeon-masters-guide.tables";

/** What the crafting limits read from a compendium item without loading it. */
const INDEX_FIELDS: readonly string[] = [
  "system.rarity",
  "system.properties",
  "system.type.value",
  "flags.dnd5e.spellLevel",
];

/**
 * Adds fields to Foundry's compendium index, so a compendium item picked
 * for a craft order can be checked before it is loaded; called at `init`.
 */
export function extendCompendiumIndex(): void {
  const config = (
    globalThis as unknown as {
      CONFIG: { Item: { compendiumIndexFields: string[] } };
    }
  ).CONFIG;
  const fields = config.Item.compendiumIndexFields;
  for (const field of INDEX_FIELDS)
    if (!fields.includes(field)) fields.push(field);
}

interface TableDocument {
  readonly name: string;
  readonly results: {
    readonly contents: readonly { readonly description?: string | null }[];
  };
}

interface LiveUser {
  readonly id: string;
  readonly isGM: boolean;
}

type PermissionActor = ActorDocument & {
  testUserPermission?(user: LiveUser, level: string): boolean;
};

const ownsOrIsGM = (
  user: LiveUser | undefined,
  actor: ActorDocument,
): boolean =>
  user !== undefined &&
  (user.isGM ||
    (actor as PermissionActor).testUserPermission?.(user, "OWNER") === true);

interface LiveGlobals {
  Hooks: HookBus;
  canvas?: CanvasLike;
  PIXI?: unknown;
  ui: { chat?: { updateMessage?(message: ChatMessageDocument): unknown } };
  dnd5e: { bastion: BastionApi };
  game: {
    settings: SettingsStore & WritableSettings;
    users: {
      get(id: string): LiveUser | undefined;
      filter(test: (u: LiveUser) => boolean): LiveUser[];
    };
    messages: { contents: readonly ChatMessageDocument[] };
    user: { isGM: boolean };
    packs: {
      get(id: string): { getDocuments(): Promise<TableDocument[]> } | undefined;
    };
  };
}

async function dmgTables(g: LiveGlobals): Promise<readonly TableData[]> {
  const pack = g.game.packs.get(DMG_TABLES);
  if (!pack) return [];
  const tables = await pack.getDocuments();
  return tables.map((t) => ({ name: t.name, results: t.results.contents }));
}

/** The start environment over the running Foundry and dnd5e. */
export function liveStartEnv(onError: (error: unknown) => void): StartEnv {
  const g = globalThis as unknown as LiveGlobals;
  return {
    port: livePort(),
    hooks: g.Hooks,
    // Read when used: dnd5e creates it in its own init.
    get bastion() {
      return g.dnd5e.bastion;
    },
    rerender: (message) => {
      g.ui.chat?.updateMessage?.(message);
    },
    settings: g.game.settings,
    messages: () => g.game.messages.contents,
    isGM: () => g.game.user.isGM,
    isOwner: (actor) =>
      (actor as ActorDocument & { isOwner?: boolean }).isOwner === true,
    dmgTables: () => dmgTables(g),
    canvas: () => g.canvas,
    gmState: settingsGmState(g.game.settings),
    canUserManage: (userId, actor) =>
      ownsOrIsGM(g.game.users.get(userId), actor),
    recipients: (actor) =>
      g.game.users.filter((u) => ownsOrIsGM(u, actor)).map((u) => u.id),
    pixi: () => g.PIXI as ReturnType<StartEnv["pixi"]>,
    onError,
  };
}

interface UiGlobals {
  foundry?: { applications?: { api?: { ApplicationV2?: ApplicationBase } } };
  document?: unknown;
  game: { settings: SettingsStore };
}

/** Foundry's window class and the page, for the Turn Console. */
export function liveConsoleUi(): ConsoleUi {
  const g = globalThis as unknown as UiGlobals;
  return {
    applicationBase: () => g.foundry?.applications?.api?.ApplicationV2,
    document: () => g.document as ButtonDocument | undefined,
    bastionsEnabled: () => {
      const config = g.game.settings.get("dnd5e", "bastionConfiguration") as
        { enabled?: unknown } | undefined;
      return config?.enabled === true;
    },
  };
}
