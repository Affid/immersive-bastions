import type { TableData } from "./categories.ts";
import type { BastionApi, HookBus } from "./completions.ts";
import { livePort } from "./live-port.ts";
import type { SettingsStore } from "./settings.ts";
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

interface LiveGlobals {
  Hooks: HookBus;
  ui: { chat?: { updateMessage?(message: ChatMessageDocument): unknown } };
  dnd5e: { bastion: BastionApi };
  game: {
    settings: SettingsStore;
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
    onError,
  };
}
