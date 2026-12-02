import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createBastionUi,
  type BastionUiDeps,
  type MakeBastionWindows,
} from "../../src/foundry/bastion-ui.ts";
import {
  createBastionWindows,
  type TabPart,
} from "../../src/foundry/bastion-window.ts";
import type { ApplicationBase } from "../../src/foundry/console-window.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Listener = (...args: never[]) => unknown;
type Call = (...args: unknown[]) => unknown;

class FakeApplication {
  static instances: FakeApplication[] = [];
  element = null;
  renders = 0;
  tab = "";
  opener: unknown = null;
  constructor() {
    FakeApplication.instances.push(this);
  }
  render(): Promise<this> {
    this.renders += 1;
    return Promise.resolve(this);
  }
}

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const part: TabPart<object> = {
  tab: "overview",
  html: () => "",
  wire: vi.fn(),
};
const make: MakeBastionWindows<BastionUiDeps> = (base, deps) =>
  createBastionWindows(base, deps, [part]);

function setup(
  options: {
    canManage?: boolean;
    load?: () => Promise<MakeBastionWindows<BastionUiDeps>>;
  } = {},
) {
  FakeApplication.instances = [];
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  world.documents.set(character.uuid, character);
  world.documents.set("Item.x", { type: "weapon" });
  world.documents.set("Compendium.world.heroes.Actor.abc", {
    type: "character",
  });
  const listeners = new Map<string, Listener[]>();
  const load = vi.fn(options.load ?? (() => Promise.resolve(make)));
  const failed = vi.fn();
  const ui = createBastionUi({
    hooks: {
      on: (hook: string, fn: Listener) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn]);
        return 1;
      },
    },
    applicationBase: () => FakeApplication as unknown as ApplicationBase,
    deps: {
      port: world.port,
      onError: vi.fn(),
      canManage: () => options.canManage ?? true,
    },
    load,
    failed,
  });
  ui.install();
  const fire = (hook: string) => {
    for (const fn of listeners.get(hook) ?? []) (fn as Call)();
  };
  return { ui, world, character, fire, load, failed };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createBastionUi", () => {
  it("opens a character's window for its owner or a GM, on a known tab or its old name", async () => {
    // Arrange
    const { ui, character } = setup();

    // Act
    const opened = [ui.open(character.uuid, "rooms")];
    await settle();
    opened.push(ui.open(character.uuid, "nowhere"));
    await settle();
    const kept = FakeApplication.instances[0]?.tab;
    opened.push(ui.open(character.uuid, "history"));
    await settle();

    // Assert
    expect(opened).toEqual([true, true, true]);
    expect(FakeApplication.instances).toHaveLength(1);
    expect(kept).toBe("facilities");
    expect(FakeApplication.instances[0]?.tab).toBe("history");
  });

  it("hands the window the facility to open at", async () => {
    // Arrange
    const open =
      vi.fn<
        (c: unknown, tab?: string, opener?: unknown, facility?: string) => void
      >();
    const { ui, character } = setup({
      load: () => Promise.resolve(() => ({ open, refresh: vi.fn() })),
    });

    // Act
    ui.open(character.uuid, "facilities", "f1");
    await settle();

    // Assert
    const [shown, tab, , facility] = open.mock.calls[0] ?? [];
    expect(shown).toBe(character);
    expect(tab).toBe("facilities");
    expect(facility).toBe("f1");
  });

  it("refuses other users, and uuids that aren't characters, without loading", async () => {
    const refused = setup({ canManage: false });
    expect(refused.ui.open("Actor.any")).toBe(false);
    const { ui, load } = setup();
    expect(ui.open("Item.x")).toBe(false);
    expect(ui.open("Compendium.world.heroes.Actor.abc")).toBe(false);
    expect(ui.open("Actor.missing")).toBe(false);
    await settle();
    expect(refused.load).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("loads the window's chunk once for opens made while it loads", async () => {
    // Arrange
    const { ui, character, load } = setup();

    // Act
    ui.open(character.uuid);
    ui.open(character.uuid);
    await settle();

    // Assert
    expect(load).toHaveBeenCalledTimes(1);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("reports a chunk that fails to load, and tries again on the next open", async () => {
    // Arrange
    const error = new TypeError("Failed to fetch dynamically imported module");
    const { ui, character, load, failed } = setup({
      load: vi
        .fn<() => Promise<MakeBastionWindows<BastionUiDeps>>>()
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(make),
    });

    // Act
    const first = ui.open(character.uuid);
    await settle();
    ui.open(character.uuid);
    await settle();

    // Assert
    expect(first).toBe(true);
    expect(failed).toHaveBeenCalledExactlyOnceWith(error);
    expect(load).toHaveBeenCalledTimes(2);
    expect(FakeApplication.instances).toHaveLength(1);
  });

  it("opens nothing for a character deleted while the chunk loaded", async () => {
    // Arrange
    const { ui, world, character } = setup();

    // Act
    ui.open(character.uuid);
    world.documents.delete(character.uuid);
    await settle();

    // Assert
    expect(FakeApplication.instances).toHaveLength(0);
  });

  it("gives the focus back to what had it when the open was asked for", async () => {
    // Arrange
    const button = { focus: vi.fn() };
    const document = { activeElement: button as unknown };
    vi.stubGlobal("document", document);
    const { ui, character } = setup();

    // Act
    ui.open(character.uuid);
    document.activeElement = { focus: vi.fn() };
    await settle();

    // Assert
    expect(FakeApplication.instances[0]?.opener).toBe(button);
  });

  it("draws open windows again as documents change", async () => {
    const { ui, character, fire } = setup();
    ui.open(character.uuid);
    await settle();

    fire("updateItem");
    await settle();

    expect(FakeApplication.instances[0]?.renders).toBe(2);
  });
});
