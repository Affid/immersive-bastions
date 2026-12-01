import { describe, expect, it } from "vitest";
import {
  fileAll,
  fileCharacter,
  renameFolder,
  type ActorFolder,
  type FolderStore,
} from "../../src/foundry/actor-folders.ts";
import { characterWithFacility, FakeActor, fakeWorld } from "../fakes.ts";
import type { FakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

class FakeFolder implements ActorFolder {
  readonly id: string;
  name: string;
  readonly type: string;
  readonly folder: { readonly id: string } | null;
  readonly flags: Record<string, Record<string, unknown>>;

  constructor(data: {
    id: string;
    name: string;
    type?: string;
    folder?: string;
    flags?: Record<string, unknown>;
  }) {
    this.id = data.id;
    this.name = data.name;
    this.type = data.type ?? "Actor";
    this.folder = data.folder ? { id: data.folder } : null;
    this.flags = { [M]: { ...data.flags } };
  }

  getFlag(scope: string, key: string): unknown {
    return this.flags[scope]?.[key];
  }

  update(data: { name?: string }): Promise<this> {
    if (data.name) this.name = data.name;
    return Promise.resolve(this);
  }
}

interface FakeStore extends FolderStore {
  readonly all: FakeFolder[];
  readonly batches: { _id: string; folder: string }[][];
}

/** Folders in memory; moves change the fake actors' folder. */
function fakeStore(world: FakeWorld): FakeStore {
  let next = 0;
  const all: FakeFolder[] = [];
  const batches: { _id: string; folder: string }[][] = [];
  return {
    all,
    batches,
    folders: () => all,
    create: async (data) => {
      // A round trip, so two filings at once overlap.
      await Promise.resolve();
      const d = data as {
        name: string;
        type: string;
        folder?: string;
        flags: Record<string, Record<string, unknown>>;
      };
      const made = new FakeFolder({
        id: `folder${String(++next)}`,
        name: d.name,
        type: d.type,
        ...(d.folder ? { folder: d.folder } : {}),
        flags: d.flags[M] ?? {},
      });
      all.push(made);
      return made;
    },
    moveActors: (moves) => {
      batches.push(moves.map((m) => ({ ...m })));
      for (const move of moves) {
        const actor = world.actors.find((a) => a.id === move._id);
        if (actor)
          (actor as unknown as { folder: { id: string } }).folder = {
            id: move.folder,
          };
      }
      return Promise.resolve();
    },
  };
}

function staffOf(world: FakeWorld, character: FakeActor, folder?: string) {
  const actor = new FakeActor({
    name: "Lio",
    type: "npc",
    ...(folder ? { folder: { id: folder } } : {}),
    flags: { [M]: { ownerUuid: character.uuid, role: "hireling" } },
  });
  world.actors.push(actor);
  return actor;
}

function bastionOf(world: FakeWorld, character: FakeActor, folder?: string) {
  const actor = new FakeActor({
    name: "Bastion",
    type: "group",
    ownership: { default: 0 },
    ...(folder ? { folder: { id: folder } } : {}),
    flags: { [M]: { ownerUuid: character.uuid } },
  });
  world.actors.push(actor);
  return actor;
}

function deps(world: FakeWorld, store: FolderStore) {
  return { port: world.port, store };
}

describe("fileCharacter", () => {
  it("files the bastion and its staff in Bastions, in a folder named after the character", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    character.name = "Seren";
    const bastion = bastionOf(world, character);
    const hireling = staffOf(world, character);
    const store = fakeStore(world);

    // Act
    const moved = await fileCharacter(character, deps(world, store));

    // Assert
    const [root, own] = store.all;
    expect(moved).toBe(2);
    expect(root).toMatchObject({ name: `${M}.folders.root`, folder: null });
    expect(root?.getFlag(M, "bastionsRoot")).toBe(true);
    expect(own).toMatchObject({ name: "Seren", folder: { id: root?.id } });
    expect(own?.getFlag(M, "folderOf")).toBe(character.uuid);
    expect(bastion.folder).toEqual({ id: own?.id });
    expect(hireling.folder).toEqual({ id: own?.id });
    expect(store.batches).toHaveLength(1);
  });

  it("moves the module's actors out of the character's own folder", async () => {
    const world = fakeWorld();
    const character = new FakeActor({ name: "Seren", folder: { id: "party" } });
    world.actors.push(character);
    const hireling = staffOf(world, character, "party");
    const store = fakeStore(world);

    await fileCharacter(character, deps(world, store));

    expect(hireling.folder?.id).toBe(store.all[1]?.id);
  });

  it("leaves an actor a GM filed somewhere else", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const filed = staffOf(world, character, "npcs");
    const store = fakeStore(world);

    // Act
    const moved = await fileCharacter(character, deps(world, store));

    // Assert: nothing to move, so no folder is made either
    expect(moved).toBe(0);
    expect(filed.folder).toEqual({ id: "npcs" });
    expect(store.all).toHaveLength(0);
  });

  it("finds its folders by their flags, whatever a GM renamed them", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const store = fakeStore(world);
    store.all.push(
      new FakeFolder({
        id: "r",
        name: "Keeps",
        flags: { bastionsRoot: true },
      }),
      new FakeFolder({
        id: "c",
        name: "Old name",
        folder: "r",
        flags: { folderOf: character.uuid },
      }),
    );
    const hireling = staffOf(world, character);

    // Act
    await fileCharacter(character, deps(world, store));

    // Assert
    expect(store.all).toHaveLength(2);
    expect(hireling.folder).toEqual({ id: "c" });
  });

  it("ignores folders of other document types", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const store = fakeStore(world);
    store.all.push(
      new FakeFolder({
        id: "j",
        name: "Bastions",
        type: "JournalEntry",
        flags: { bastionsRoot: true, folderOf: character.uuid },
      }),
    );
    staffOf(world, character);

    await fileCharacter(character, deps(world, store));

    expect(store.all.map((f) => f.type)).toEqual([
      "JournalEntry",
      "Actor",
      "Actor",
    ]);
  });

  it("makes one root and one character folder for filings at once", async () => {
    // Arrange: two characters' actors made in the same moment
    const world = fakeWorld();
    const first = characterWithFacility(world).character;
    const second = characterWithFacility(world).character;
    staffOf(world, first);
    staffOf(world, second);
    const store = fakeStore(world);

    // Act
    await Promise.all([
      fileCharacter(first, deps(world, store)),
      fileCharacter(first, deps(world, store)),
      fileCharacter(second, deps(world, store)),
    ]);

    // Assert
    const roots = store.all.filter((f) => f.getFlag(M, "bastionsRoot"));
    const owners = store.all.map((f) => f.getFlag(M, "folderOf"));
    expect(roots).toHaveLength(1);
    expect(owners.filter((o) => o === first.uuid)).toHaveLength(1);
    expect(owners.filter((o) => o === second.uuid)).toHaveLength(1);
  });

  it("files no actor of another character", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const other = characterWithFacility(world).character;
    const theirs = staffOf(world, other);
    staffOf(world, character);
    const store = fakeStore(world);

    await fileCharacter(character, deps(world, store));

    expect(theirs.folder).toBeNull();
  });
});

describe("renameFolder", () => {
  it("renames the character's folder with the character", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const store = fakeStore(world);
    const own = new FakeFolder({
      id: "c",
      name: "Seren",
      flags: { folderOf: character.uuid },
    });
    store.all.push(own);
    character.name = "Seren Vale";

    await renameFolder(character, deps(world, store));

    expect(own.name).toBe("Seren Vale");
  });

  it("makes no folder for a character without one", async () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const store = fakeStore(world);

    await renameFolder(character, deps(world, store));

    expect(store.all).toHaveLength(0);
  });
});

describe("fileAll", () => {
  it("files every character's actors at the GM's login and renames drifted folders", async () => {
    // Arrange
    const world = fakeWorld();
    const first = characterWithFacility(world).character;
    const second = characterWithFacility(world).character;
    second.name = "Brannoc";
    const store = fakeStore(world);
    store.all.push(
      new FakeFolder({
        id: "c",
        name: "Old",
        flags: { folderOf: second.uuid },
      }),
    );
    const mine = staffOf(world, first);
    const theirs = bastionOf(world, second);

    // Act
    await fileAll([first, second], { ...deps(world, store), onError: fail });

    // Assert
    expect(mine.folder).not.toBeNull();
    expect(theirs.folder).toEqual({ id: "c" });
    expect(store.all.find((f) => f.id === "c")?.name).toBe("Brannoc");
  });

  it("goes on past a character whose filing fails", async () => {
    // Arrange
    const world = fakeWorld();
    const first = characterWithFacility(world).character;
    const second = characterWithFacility(world).character;
    staffOf(world, first);
    const theirs = staffOf(world, second);
    const store = fakeStore(world);
    const failing: FolderStore = {
      ...store,
      moveActors: (moves) =>
        moves.some((m) => m._id !== theirs.id)
          ? Promise.reject(new Error("no"))
          : store.moveActors(moves),
    };
    const errors: unknown[] = [];

    // Act
    await fileAll([first, second], {
      port: world.port,
      store: failing,
      onError: (e) => errors.push(e),
    });

    // Assert
    expect(errors).toHaveLength(1);
    expect(theirs.folder).not.toBeNull();
  });
});

function fail(error: unknown): never {
  throw error;
}
