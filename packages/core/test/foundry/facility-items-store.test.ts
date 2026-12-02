import { afterEach, describe, expect, it, vi } from "vitest";
import type { FacilityItemData } from "../../src/domain/facility-make.ts";
import { liveFacilityStore } from "../../src/foundry/facility-items-store.ts";

const item = (name: string): FacilityItemData => ({
  name,
  type: "facility",
  img: "icons/x.webp",
  system: { type: { value: "special", subtype: name } },
  flags: {},
});

function stubFoundry(options: { pack?: boolean; locked?: boolean } = {}) {
  const configure = vi.fn(() => Promise.resolve());
  const pack = {
    collection: "world.bastion-facilities",
    locked: options.locked ?? false,
    getIndex: vi.fn(() =>
      Promise.resolve([
        {
          type: "facility",
          system: { type: { value: "special", subtype: "smithy" } },
        },
      ]),
    ),
    configure,
  };
  const createCompendium = vi.fn(() => Promise.resolve(pack));
  const createDocuments = vi.fn((data: object[]) => Promise.resolve(data));
  vi.stubGlobal("game", {
    packs: {
      get: (id: string) =>
        options.pack && id === "world.bastion-facilities" ? pack : undefined,
    },
    modules: {
      get: (id: string) =>
        id === "dnd-dungeon-masters-guide" ? { active: true } : undefined,
    },
  });
  vi.stubGlobal("foundry", {
    documents: { collections: { CompendiumCollection: { createCompendium } } },
  });
  vi.stubGlobal("CONFIG", { Item: { documentClass: { createDocuments } } });
  return { pack, configure, createCompendium, createDocuments };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveFacilityStore", () => {
  it("reads nothing when there is no compendium yet", async () => {
    // Arrange
    stubFoundry();

    // Act
    const present = await liveFacilityStore(
      () => "Bastion facilities",
    ).present();

    // Assert
    expect(present.size).toBe(0);
  });

  it("reads the facilities the compendium holds", async () => {
    // Arrange
    const { pack } = stubFoundry({ pack: true });

    // Act
    const present = await liveFacilityStore(() => "P").present();

    // Assert
    expect([...present]).toEqual(["special:smithy"]);
    expect(pack.getIndex).toHaveBeenCalledWith({ fields: ["system.type"] });
  });

  it("makes the compendium, players at Observer, then the items in it", async () => {
    // Arrange
    const { configure, createCompendium, createDocuments } = stubFoundry();

    // Act
    const count = await liveFacilityStore(() => "Bastion facilities").make([
      item("pub"),
      item("library"),
    ]);

    // Assert
    expect(count).toBe(2);
    expect(createCompendium).toHaveBeenCalledWith({
      label: "Bastion facilities",
      name: "bastion-facilities",
      type: "Item",
    });
    expect(configure).toHaveBeenCalledWith({
      ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" },
    });
    expect(createDocuments).toHaveBeenCalledWith(
      [item("pub"), item("library")],
      { pack: "world.bastion-facilities" },
    );
  });

  it("adds to a compendium the GM locked, and locks it again", async () => {
    // Arrange
    const { configure, createCompendium } = stubFoundry({
      pack: true,
      locked: true,
    });

    // Act
    await liveFacilityStore(() => "P").make([item("pub")]);

    // Assert
    expect(createCompendium).not.toHaveBeenCalled();
    expect(configure.mock.calls).toEqual([
      [{ locked: false }],
      [{ locked: true }],
    ]);
  });

  it("makes nothing for no items, and knows whether the DMG module is on", async () => {
    // Arrange
    const { createCompendium } = stubFoundry();
    const store = liveFacilityStore(() => "P");

    // Act / Assert
    expect(await store.make([])).toBe(0);
    expect(createCompendium).not.toHaveBeenCalled();
    expect(store.dmgActive()).toBe(true);
  });
});
