import { MODULE_ID } from "../constants.ts";
import { linkedUuids } from "./categories.ts";
import type { LoreEntry, LoreJournals } from "./lore-journal.ts";

/**
 * The live lore journals and the DMG's Common implements table
 * (docs/PLAN.md 8.6), in the GM's chunk.
 */
interface FolderLike {
  readonly id: string;
  readonly type: string;
  getFlag(scope: string, key: string): unknown;
}

interface JournalGlobals {
  game: {
    journal: { get(id: string): LoreEntry | undefined };
    folders: { find(fn: (f: FolderLike) => boolean): FolderLike | undefined };
    i18n: { localize(key: string): string };
  };
  Folder: { create(data: object): Promise<FolderLike | undefined> };
  JournalEntry: { create(data: object): Promise<LoreEntry | undefined> };
  fromUuid(uuid: string): Promise<unknown>;
}

const FOLDER_FLAG = "loreFolder";

/** The DMG module's "Implements - Common" table. */
export const IMPLEMENTS_COMMON =
  "Compendium.dnd-dungeon-masters-guide.tables.RollTable.dmgImplementsCom";

const g = (): JournalGlobals => globalThis as unknown as JournalGlobals;

/** The folder being made, so two journals made at once share it. */
let making: Promise<FolderLike | undefined> | undefined;

function makeFolder(): Promise<FolderLike | undefined> {
  making ??= g()
    .Folder.create({
      name: g().game.i18n.localize(`${MODULE_ID}.research.folder`),
      type: "JournalEntry",
      flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } },
    })
    .finally(() => {
      making = undefined;
    });
  return making;
}

function loreFolder(): Promise<FolderLike | undefined> {
  const found = g().game.folders.find(
    (f) =>
      f.type === "JournalEntry" && f.getFlag(MODULE_ID, FOLDER_FLAG) === true,
  );
  return found ? Promise.resolve(found) : makeFolder();
}

export const liveLoreJournals: LoreJournals = Object.freeze({
  get: (id: string) => g().game.journal.get(id),
  create: async (data: {
    readonly name: string;
    readonly ownership: Readonly<Record<string, number>>;
  }) => {
    const folder = await loreFolder();
    const made = await g().JournalEntry.create({
      ...data,
      ...(folder ? { folder: folder.id } : {}),
    });
    if (!made) throw new Error("The lore journal could not be created");
    return made;
  },
});

interface DrawnResult {
  readonly documentUuid?: string | null;
  readonly description?: string | null;
}

interface DrawableTable {
  readonly documentName?: unknown;
  draw?(options: object): Promise<{ readonly results: readonly DrawnResult[] }>;
}

/** A Common implement's uuid from the DMG's table; none without it. */
export async function liveDrawImplement(): Promise<string | undefined> {
  const table = (await g().fromUuid(IMPLEMENTS_COMMON)) as DrawableTable | null;
  if (table?.documentName !== "RollTable" || typeof table.draw !== "function")
    return undefined;
  const { results } = await table.draw({ displayChat: false });
  const [result] = results;
  if (result?.documentUuid) return result.documentUuid;
  return linkedUuids(result?.description ?? "")[0];
}
