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

interface StubOptions {
  readonly pack?: boolean;
  readonly locked?: boolean;
  /** Foundry refuses to make the compendium. */
  readonly noPack?: Error;
  /** Foundry refuses the items. */
  readonly noWrite?: Error;
  /** Foundry refuses to lock the compendium again. */
  readonly noRelock?: Error;
}

function stubFoundry(options: StubOptions = {}) {
  const configure = vi.fn((settings: { locked?: boolean }) =>
    settings.locked === true && options.noRelock
      ? Promise.reject(options.noRelock)
      : Promise.resolve(),
  );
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
  const createCompendium = vi.fn(() =>
    options.noPack ? Promise.reject(options.noPack) : Promise.resolve(pack),
  );
  const createDocuments = vi.fn((data: object[]) =>
    options.noWrite ? Promise.reject(options.noWrite) : Promise.resolve(data),
  );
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

  it("locks a compendium again after a failed write, and passes that write's error on", async () => {
    // Arrange
    const noWrite = new Error("write refused");
    const { configure } = stubFoundry({ pack: true, locked: true, noWrite });

    // Act
    const made = liveFacilityStore(() => "P").make([item("pub")]);

    // Assert
    await expect(made).rejects.toBe(noWrite);
    expect(configure.mock.calls).toEqual([
      [{ locked: false }],
      [{ locked: true }],
    ]);
  });

  it("keeps the write's error when locking again fails too, saying the compendium is unlocked", async () => {
    // Arrange
    const noWrite = new Error("write refused");
    const noRelock = new Error("lock refused");
    stubFoundry({ pack: true, locked: true, noWrite, noRelock });

    // Act
    const failure: unknown = await liveFacilityStore(() => "P")
      .make([item("pub")])
      .catch((error: unknown) => error);

    // Assert
    expect(failure).toBeInstanceOf(AggregateError);
    expect((failure as AggregateError).errors).toEqual([noWrite, noRelock]);
    expect((failure as AggregateError).message).toContain("unlocked");
  });

  it("makes no items when Foundry won't make the compendium", async () => {
    // Arrange
    const noPack = new Error("not allowed");
    const { createDocuments } = stubFoundry({ noPack });

    // Act
    const made = liveFacilityStore(() => "P").make([item("pub")]);

    // Assert
    await expect(made).rejects.toBe(noPack);
    expect(createDocuments).not.toHaveBeenCalled();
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
