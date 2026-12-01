import type { ActorFolder, ActorMove, FolderStore } from "./actor-folders.ts";

/** The world's Actor folders and batched moves, in the GM's chunk. */
interface FolderGlobals {
  game: {
    folders: { filter(fn: (f: ActorFolder) => boolean): ActorFolder[] };
  };
  Folder: { create(data: object): Promise<ActorFolder | undefined> };
  Actor: {
    implementation: {
      updateDocuments(updates: readonly ActorMove[]): Promise<unknown>;
    };
  };
}

const g = (): FolderGlobals => globalThis as unknown as FolderGlobals;

export const liveFolderStore: FolderStore = Object.freeze({
  folders: () => g().game.folders.filter((f) => f.type === "Actor"),
  create: (data: object) => g().Folder.create(data),
  moveActors: (moves: readonly ActorMove[]) =>
    g().Actor.implementation.updateDocuments(moves),
});
