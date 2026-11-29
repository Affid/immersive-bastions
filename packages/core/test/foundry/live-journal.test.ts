import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMPLEMENTS_COMMON,
  liveDrawImplement,
  liveLoreJournals,
} from "../../src/foundry/live-journal.ts";

const M = "immersive-bastions";

function stub(options: {
  folder?: object;
  table?: object | null;
  journal?: object;
}) {
  const folderCreate = vi.fn(() => Promise.resolve({ id: "f-new" }));
  const journalCreate = vi.fn((data: object) =>
    Promise.resolve({ id: "j1", ...data }),
  );
  const fromUuid = vi.fn(() => Promise.resolve(options.table ?? null));
  vi.stubGlobal("game", {
    journal: { get: () => options.journal },
    folders: {
      find: (fn: (f: object) => boolean) =>
        [options.folder].filter((f): f is object => f !== undefined).find(fn),
    },
    i18n: { localize: (key: string) => key },
  });
  vi.stubGlobal("Folder", { create: folderCreate });
  vi.stubGlobal("JournalEntry", { create: journalCreate });
  vi.stubGlobal("fromUuid", fromUuid);
  return { folderCreate, journalCreate, fromUuid };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveLoreJournals", () => {
  it("makes the lore folder once, then journals in it", async () => {
    // Arrange
    const { folderCreate, journalCreate } = stub({});

    // Act
    await liveLoreJournals.create({ name: "Lore", ownership: { default: 0 } });

    // Assert
    expect(folderCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "JournalEntry",
        flags: { [M]: { loreFolder: true } },
      }),
    );
    expect(journalCreate).toHaveBeenCalledWith({
      name: "Lore",
      ownership: { default: 0 },
      folder: "f-new",
    });
  });

  it("uses the folder it made before, and finds journals by id", async () => {
    // Arrange
    const folder = {
      id: "f1",
      type: "JournalEntry",
      getFlag: (scope: string, key: string) =>
        scope === M && key === "loreFolder",
    };
    const { folderCreate, journalCreate } = stub({
      folder,
      journal: { id: "j9" },
    });

    // Act
    await liveLoreJournals.create({ name: "Lore", ownership: {} });

    // Assert
    expect(folderCreate).not.toHaveBeenCalled();
    expect(journalCreate.mock.calls[0]?.[0]).toMatchObject({ folder: "f1" });
    expect(liveLoreJournals.get("j9")).toEqual({ id: "j9" });
  });
});

describe("liveDrawImplement", () => {
  it("draws the DMG table quietly and reads the item's link", async () => {
    // Arrange
    const draw = vi.fn(() =>
      Promise.resolve({
        results: [{ description: "@UUID[Compendium.x.y.Item.wand]{Wand}" }],
      }),
    );
    const { fromUuid } = stub({ table: { documentName: "RollTable", draw } });

    // Act
    const uuid = await liveDrawImplement();

    // Assert
    expect(fromUuid).toHaveBeenCalledWith(IMPLEMENTS_COMMON);
    expect(draw).toHaveBeenCalledWith({ displayChat: false });
    expect(uuid).toBe("Compendium.x.y.Item.wand");
  });

  it("takes a document result's uuid, and gives none without the table", async () => {
    stub({
      table: {
        documentName: "RollTable",
        draw: () => Promise.resolve({ results: [{ documentUuid: "Item.a" }] }),
      },
    });
    expect(await liveDrawImplement()).toBe("Item.a");

    stub({ table: null });
    expect(await liveDrawImplement()).toBeUndefined();
  });
});

describe("the lore folder made for two journals at once", () => {
  it("is made once", async () => {
    // Arrange
    const { folderCreate } = stub({});

    // Act
    await Promise.all([
      liveLoreJournals.create({ name: "A", ownership: {} }),
      liveLoreJournals.create({ name: "B", ownership: {} }),
    ]);

    // Assert
    expect(folderCreate).toHaveBeenCalledTimes(1);
  });
});
