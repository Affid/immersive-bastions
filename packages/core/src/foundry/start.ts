import type { MagicCategory } from "../domain/caps.ts";
import {
  ensureBastionActor,
  ensureRoomContainer,
  hasFacilities,
} from "./bastion-actor.ts";
import { indexTables, resolveCategory, type TableData } from "./categories.ts";
import { installChatCards, lockedCardData } from "./chat.ts";
import {
  installCompletions,
  type BastionApi,
  type HookBus,
} from "./completions.ts";
import { installOrderHooks } from "./orders.ts";
import type { FoundryPort } from "./port.ts";
import {
  readCategoryOverrides,
  readSettings,
  type SettingsStore,
} from "./settings.ts";
import {
  isFacility,
  type ActorDocument,
  type ChatMessageDocument,
  type ItemDocument,
} from "./types.ts";

/** What the running Foundry and dnd5e give the module at `ready`. */
export interface StartEnv {
  readonly port: FoundryPort;
  readonly hooks: HookBus;
  readonly bastion: BastionApi;
  readonly settings: SettingsStore;
  readonly messages: () => readonly ChatMessageDocument[];
  readonly isGM: () => boolean;
  readonly isOwner: (actor: ActorDocument) => boolean;
  readonly rerender: (message: ChatMessageDocument) => void;
  /** The DMG module's tables compendium, when installed. */
  readonly dmgTables: () => Promise<readonly TableData[]>;
  readonly onError: (error: unknown) => void;
}

const DMG_TABLES_LOADED = new Map<string, MagicCategory>();

async function setUpBastions(env: StartEnv): Promise<void> {
  for (const character of env.port.characters())
    if (hasFacilities(character)) await ensureBastionActor(character, env.port);
}

async function onFacilityCreated(
  item: ItemDocument,
  env: StartEnv,
): Promise<void> {
  const character = item.parent;
  if (!isFacility(item) || character?.type !== "character") return;
  const bastion = await ensureBastionActor(character, env.port);
  await ensureRoomContainer(bastion, item);
}

/**
 * What must listen before the chat log first draws its messages, which
 * happens before `ready`; called at `init`.
 */
export function startEarly(env: StartEnv): void {
  installChatCards(env.hooks, {
    port: env.port,
    settings: () => readSettings(env.settings),
    messages: env.messages,
    onError: env.onError,
    isGM: env.isGM,
    canManage: (character) => env.isGM() || env.isOwner(character),
    rerender: env.rerender,
  });
}

/** Wires the module into dnd5e's bastion; called once Foundry is ready. */
export function startModule(env: StartEnv): void {
  const { port, hooks, onError } = env;
  const settings = () => readSettings(env.settings);
  let tables: ReadonlyMap<string, MagicCategory> = DMG_TABLES_LOADED;
  env
    .dmgTables()
    .then((data) => {
      tables = indexTables(data);
    })
    .catch(onError);
  const categoryOf = (item: Parameters<typeof resolveCategory>[0]) =>
    resolveCategory(item, {
      overrides: readCategoryOverrides(env.settings),
      tables,
    });
  const payment = { port, settings, messages: env.messages };

  installCompletions(env.bastion, hooks, {
    port,
    settings,
    onError,
    onLocked: async (facility, batch, entry) => {
      await port.createChatMessage(
        lockedCardData(facility, batch, entry, { port }),
      );
    },
  });
  installOrderHooks(hooks, { ...payment, categoryOf, onError });

  hooks.on("createItem", (item: ItemDocument) => {
    if (port.isActiveGM()) onFacilityCreated(item, env).catch(onError);
  });
  if (port.isActiveGM()) setUpBastions(env).catch(onError);
}
