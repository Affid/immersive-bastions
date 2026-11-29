import { MODULE_ID } from "../constants.ts";
import { plainName } from "./circle.ts";
import { flag, FLAG } from "./flags.ts";
import type { FoundryPort } from "./port.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The character's lore journal (docs/PLAN.md 8.6), in the GM's chunk: one
 * journal entry per character, which its player owners may read. Each
 * question is a page, hidden from players until the GM answers it. Only
 * the GM's client creates and changes them; players can't create journals.
 */
export interface LorePage {
  readonly id: string;
  readonly uuid: string;
  update(data: object): Promise<unknown>;
}

export interface LoreEntry {
  readonly id: string;
  readonly uuid: string;
  update(data: object): Promise<unknown>;
  createEmbeddedDocuments(
    type: "JournalEntryPage",
    data: readonly object[],
  ): Promise<readonly LorePage[]>;
}

/** The world's journals, as the lore journal needs them. */
export interface LoreJournals {
  get(id: string): LoreEntry | undefined;
  /** Creates an entry in the "Bastion lore" folder. */
  create(data: {
    readonly name: string;
    readonly ownership: Readonly<Record<string, number>>;
  }): Promise<LoreEntry>;
}

/** Foundry's ownership levels the journal uses. */
export const NONE = 0;
export const OBSERVER = 2;
const OWNER = 3;
/** A page at this level takes its entry's ownership. */
export const INHERIT = -1;

/** Everyone who owns the character may read its lore; nobody else. */
export function readersOf(
  character: ActorDocument,
): Readonly<Record<string, number>> {
  const owners = Object.entries(character.ownership).filter(
    ([user, level]) => user !== "default" && level >= OWNER,
  );
  return Object.freeze({
    default: NONE,
    ...Object.fromEntries(owners.map(([user]) => [user, OBSERVER])),
  });
}

export interface JournalDeps {
  readonly port: FoundryPort;
  readonly journals: LoreJournals;
}

/** The character's lore journal, made the first time (or when deleted). */
export async function loreJournalOf(
  character: ActorDocument,
  bastion: ActorDocument,
  deps: JournalDeps,
): Promise<LoreEntry> {
  const id = flag(bastion, FLAG.loreJournal);
  const found = typeof id === "string" ? deps.journals.get(id) : undefined;
  if (found) return found;
  const made = await deps.journals.create({
    name: deps.port.localize(`${MODULE_ID}.research.journal`, {
      name: plainName(character.name),
    }),
    ownership: readersOf(character),
  });
  await bastion.setFlag(MODULE_ID, FLAG.loreJournal, made.id);
  return made;
}

/** A question's page, hidden from players until it is answered. */
export async function addQuestionPage(
  entry: LoreEntry,
  title: string,
  html: string,
): Promise<LorePage | undefined> {
  const [page] = await entry.createEmbeddedDocuments("JournalEntryPage", [
    {
      name: title,
      type: "text",
      text: { content: html },
      ownership: { default: NONE },
    },
  ]);
  return page;
}
