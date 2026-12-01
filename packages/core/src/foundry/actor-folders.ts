import { MODULE_ID } from "../constants.ts";
import { findBastionActor } from "./bastion-actor.ts";
import type { FoundryPort } from "./port.ts";
import { createSerializer } from "./serial.ts";
import type { ActorDocument } from "./types.ts";

/**
 * The Actors directory kept tidy (docs/PLAN-UX.md 3.6): a root folder,
 * "Bastions", with a folder per character holding its bastion actor and
 * all its staff. GM-only work, in the `gm-services` chunk. Only GMs can
 * create or change folders, so their flags can be trusted.
 */

/** The flags on the module's own Actor folders. */
export const FOLDER_FLAG = Object.freeze({
  root: "bastionsRoot",
  owner: "folderOf",
});

export interface ActorFolder {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  getFlag(scope: string, key: string): unknown;
  update(data: object): Promise<unknown>;
}

export interface ActorMove {
  readonly _id: string;
  readonly folder: string;
}

/** The world's folders, as the filing uses them. */
export interface FolderStore {
  folders(): readonly ActorFolder[];
  create(data: object): Promise<ActorFolder | undefined>;
  /** Moves actors into folders, in one batch. */
  moveActors(moves: readonly ActorMove[]): Promise<unknown>;
}

export interface FolderDeps {
  readonly port: FoundryPort;
  readonly store: FolderStore;
}

function findFolder(
  store: FolderStore,
  key: string,
  value: unknown,
): ActorFolder | undefined {
  return store
    .folders()
    .find((f) => f.type === "Actor" && f.getFlag(MODULE_ID, key) === value);
}

/** Folders being made, so two filings at once make one. */
const making = new Map<string, Promise<ActorFolder | undefined>>();

function makeOnce(
  key: string,
  make: () => Promise<ActorFolder | undefined>,
): Promise<ActorFolder | undefined> {
  const pending = making.get(key);
  if (pending) return pending;
  const made = make().finally(() => making.delete(key));
  making.set(key, made);
  return made;
}

function rootFolder(deps: FolderDeps): Promise<ActorFolder | undefined> {
  const found = findFolder(deps.store, FOLDER_FLAG.root, true);
  if (found) return Promise.resolve(found);
  return makeOnce(FOLDER_FLAG.root, () =>
    deps.store.create({
      name: deps.port.localize(`${MODULE_ID}.folders.root`),
      type: "Actor",
      flags: { [MODULE_ID]: { [FOLDER_FLAG.root]: true } },
    }),
  );
}

/** The character's folder inside "Bastions", made when missing. */
function characterFolder(
  character: ActorDocument,
  deps: FolderDeps,
): Promise<ActorFolder | undefined> {
  const found = findFolder(deps.store, FOLDER_FLAG.owner, character.uuid);
  if (found) return Promise.resolve(found);
  return makeOnce(character.uuid, async () => {
    const root = await rootFolder(deps);
    return deps.store.create({
      name: character.name,
      type: "Actor",
      ...(root ? { folder: root.id } : {}),
      flags: { [MODULE_ID]: { [FOLDER_FLAG.owner]: character.uuid } },
    });
  });
}

/** The character's bastion actor and staff. */
function modulesActors(
  character: ActorDocument,
  port: FoundryPort,
): ActorDocument[] {
  const bastion = findBastionActor(character, port);
  return [...(bastion ? [bastion] : []), ...port.staffOf(character)];
}

/**
 * Whether nobody filed the actor: it sits at the root or in the
 * character's own folder. One a GM put elsewhere stays there.
 */
function isLoose(actor: ActorDocument, character: ActorDocument): boolean {
  const at = actor.folder?.id ?? null;
  return at === null || at === (character.folder?.id ?? null);
}

/** One filing at a time per character. */
const filing = createSerializer();

/**
 * Moves the character's loose bastion actor and staff into its folder,
 * making the folders only when something moves. Returns how many moved.
 */
export function fileCharacter(
  character: ActorDocument,
  deps: FolderDeps,
): Promise<number> {
  return filing(character.uuid, async () => {
    const loose = modulesActors(character, deps.port).filter((a) =>
      isLoose(a, character),
    );
    if (loose.length === 0) return 0;
    const folder = await characterFolder(character, deps);
    if (!folder) return 0;
    const moves = loose
      .filter((a) => a.folder?.id !== folder.id)
      .map((a) => ({ _id: a.id, folder: folder.id }));
    if (moves.length > 0) await deps.store.moveActors(moves);
    return moves.length;
  });
}

/** The character's folder follows its name; no folder is made for it. */
export async function renameFolder(
  character: ActorDocument,
  deps: FolderDeps,
): Promise<void> {
  const folder = findFolder(deps.store, FOLDER_FLAG.owner, character.uuid);
  if (folder && character.name && folder.name !== character.name)
    await folder.update({ name: character.name });
}

/**
 * At the GM's login: every character's loose actors move in, and folders
 * a rename missed follow their character. One failure stops no other.
 */
export async function fileAll(
  characters: readonly ActorDocument[],
  deps: FolderDeps & { readonly onError: (error: unknown) => void },
): Promise<void> {
  for (const character of characters) {
    await fileCharacter(character, deps).catch(deps.onError);
    await renameFolder(character, deps).catch(deps.onError);
  }
}
