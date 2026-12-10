import { DIALOG_WIDTH } from "../constants.ts";
import type { TableData } from "./categories.ts";
import { lazyLoad, loadFailure } from "./lazy-load.ts";
import { livePresetSource } from "./live-presets.ts";
import type { BastionApi, HookBus } from "./completions.ts";
import type { ConsoleUi } from "./console.ts";
import type { ButtonDocument } from "./console-button.ts";
import type { ApplicationBase } from "./console-window.ts";
import type { LiveRun } from "./run-control.ts";
import { liveCostLookups } from "./live-costs.ts";
import { livePort } from "./live-port.ts";
import type { FoundryPort } from "./port.ts";
import { escapeHtml } from "./html.ts";
import type { AskAnswer, AskButton } from "./recruit-issue.ts";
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
  "system.type.subtype",
  "system.type.baseItem",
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
      readonly activeGM?: LiveUser | null;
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

/**
 * The start environment over the running Foundry and dnd5e. The GM's
 * services come in from `index.ts`, the only file that may `import()`
 * their chunk; passed in rather than spread on, so `bastion` stays a
 * getter.
 */
export function liveStartEnv(
  onError: (error: unknown) => void,
  askGm: StartEnv["askGm"],
  services: StartEnv["services"],
  loadOutcomeAsk?: StartEnv["outcomeAsk"],
  loadAdoption?: StartEnv["adoption"],
  loadMigration?: StartEnv["migration"],
  runHold?: StartEnv["runHold"],
): StartEnv {
  const g = globalThis as unknown as LiveGlobals;
  const port = livePort();
  return {
    port,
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
    gmOnline: () => g.game.users.activeGM != null,
    recipients: (actor) =>
      g.game.users.filter((u) => ownsOrIsGM(u, actor)).map((u) => u.id),
    pixi: () => g.PIXI as ReturnType<StartEnv["pixi"]>,
    askGm,
    costLookups: liveCostLookups(port),
    gmIds: () => g.game.users.filter((u) => u.isGM).map((u) => u.id),
    presetSource: livePresetSource(),
    services,
    ...(runHold ? { runHold } : {}),
    ...chunkLoaders(port, onError, {
      outcomeAsk: loadOutcomeAsk,
      adoption: loadAdoption,
      migration: loadMigration,
    }),
    onError,
  };
}

/** The chunks loaded on first use, each failure reported once. */
function chunkLoaders(
  port: FoundryPort,
  onError: (error: unknown) => void,
  load: {
    readonly outcomeAsk: StartEnv["outcomeAsk"];
    readonly adoption: StartEnv["adoption"];
    readonly migration: StartEnv["migration"];
  },
): Pick<StartEnv, "outcomeAsk" | "adoption" | "migration"> {
  const failed = loadFailure(port, onError);
  return {
    ...(load.outcomeAsk
      ? { outcomeAsk: lazyLoad(load.outcomeAsk, failed) }
      : {}),
    ...(load.adoption ? { adoption: lazyLoad(load.adoption, failed) } : {}),
    // Tried at each GM login: a failed load asks to reload; the start logs it.
    ...(load.migration
      ? {
          migration: lazyLoad(
            load.migration,
            loadFailure(port, () => undefined),
          ),
        }
      : {}),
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

interface RunGlobals {
  game: {
    settings: WritableSettings;
    time: { worldTime: number; advance(seconds: number): Promise<unknown> };
  };
  foundry: {
    applications: {
      api: { DialogV2: { wait(options: object): Promise<unknown> } };
    };
  };
}

/** dnd5e's calendar flag and turn record, the clock, and Foundry's dialog. */
export function liveRun(): LiveRun {
  const g = globalThis as unknown as RunGlobals;
  return {
    calendar: () => {
      const config = g.game.settings.get("dnd5e", "calendarConfig") as
        { enabled?: unknown } | undefined;
      return config?.enabled === true;
    },
    advanceClock: (seconds) => g.game.time.advance(seconds),
    recordTurn: async () => {
      const turns = g.game.settings.get("dnd5e", "bastionTurns");
      await g.game.settings.set("dnd5e", "bastionTurns", [
        ...(Array.isArray(turns) ? (turns as unknown[]) : []),
        g.game.time.worldTime,
      ]);
    },
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    choose: async (title, content, buttons) => {
      const picked = await g.foundry.applications.api.DialogV2.wait({
        window: { title },
        position: { width: DIALOG_WIDTH },
        content,
        buttons: buttons.map((b, i) => ({
          action: b.action,
          label: b.label,
          default: i === 0,
        })),
        rejectClose: false,
        modal: true,
      });
      return typeof picked === "string" ? picked : null;
    },
  };
}

interface DialogGlobals {
  foundry?: {
    applications?: {
      api?: { DialogV2?: { confirm(options: object): Promise<unknown> } };
    };
  };
}

/** Foundry's yes/no dialog; the text is escaped. */
export async function liveConfirm(
  title: string,
  text: string,
): Promise<boolean> {
  const dialog = (globalThis as DialogGlobals).foundry?.applications?.api
    ?.DialogV2;
  if (!dialog) return false;
  const answer = await dialog.confirm({
    window: { title },
    content: `<p>${escapeHtml(text)}</p>`,
  });
  return answer === true;
}

interface BrowserGlobals {
  dnd5e?: {
    applications?: {
      CompendiumBrowser?: {
        selectOne(options: object): Promise<string | null>;
      };
    };
  };
}

/** dnd5e's Compendium Browser in selection mode: one uuid, or null. */
export async function liveBrowseActor(options: object): Promise<string | null> {
  const browser = (globalThis as BrowserGlobals).dnd5e?.applications
    ?.CompendiumBrowser;
  if (!browser) return null;
  return browser.selectOne(options);
}

interface AskButtonElement {
  readonly form?: {
    readonly elements: {
      namedItem(name: string): { readonly value?: string } | null;
    };
  } | null;
}

interface WaitGlobals {
  foundry?: {
    applications?: {
      api?: { DialogV2?: { wait(options: object): Promise<unknown> } };
    };
  };
}

const isAnswer = (value: unknown): value is AskAnswer =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as AskAnswer).action === "string" &&
  typeof (value as AskAnswer).count === "number";

/** Foundry's dialog with buttons: the button pressed and the count field. */
export async function liveAsk(
  title: string,
  content: string,
  buttons: readonly AskButton[],
): Promise<AskAnswer | null> {
  const dialog = (globalThis as WaitGlobals).foundry?.applications?.api
    ?.DialogV2;
  if (!dialog) return null;
  const picked = await dialog.wait({
    window: { title },
    position: { width: DIALOG_WIDTH },
    content,
    rejectClose: false,
    modal: true,
    buttons: buttons.map((b, i) => ({
      action: b.action,
      label: b.label,
      default: i === 0,
      callback: (_event: unknown, button: AskButtonElement): AskAnswer => ({
        action: b.action,
        count: Number(button.form?.elements.namedItem("count")?.value ?? 0),
      }),
    })),
  });
  return isAnswer(picked) ? picked : null;
}
