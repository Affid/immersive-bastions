import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import type { SheetBastionChunk } from "../../src/foundry/sheet-bastion.ts";
import {
  installSheetControls,
  type SheetDeps,
} from "../../src/foundry/sheet-controls.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

type Listener = (...args: unknown[]) => unknown;

class FakeNode {
  hidden = false;
  isConnected = true;
  removed = false;
  remove(): void {
    this.removed = true;
    this.isConnected = false;
  }
}

/** dnd5e's Bastion tab: its name, its lists, its roster. */
class FakeTab {
  readonly name = new FakeNode();
  readonly contents = new FakeNode();
  readonly roster = new FakeNode();
  section: (FakeNode & { where: string }) | null = null;
  constructor() {
    Object.assign(this.contents, {
      insertAdjacentHTML: (where: string) => {
        this.section = Object.assign(new FakeNode(), { where });
      },
    });
  }
  querySelector(selector: string): unknown {
    if (selector === "section.name") return this.name;
    if (selector === "section.contents") return this.contents;
    if (selector === "section.roster") return this.roster;
    if (selector === ".immersive-bastions-sheet") return this.section;
    return null;
  }
}

function setup(settings = DEFAULT_SETTINGS) {
  const world = fakeWorld();
  const listeners = new Map<string, Listener[]>();
  const draw = vi.fn();
  const load = vi.fn(() =>
    Promise.resolve({ draw } as unknown as SheetBastionChunk),
  );
  const askGm = vi.fn(() => Promise.resolve({ ok: true as const }));
  const deps: SheetDeps = {
    port: world.port,
    settings: () => settings,
    onError: vi.fn(),
    rollEvent: vi.fn(),
    gm: memoryGmState(),
    serial: (_key: string, task: () => Promise<unknown>) => task(),
    isGM: () => false,
    canManage: () => true,
    canUserManage: () => true,
    recipients: () => [],
    askGm,
    openBastion: vi.fn(),
    load,
    failed: vi.fn(),
  } as unknown as SheetDeps;
  installSheetControls(
    {
      on: (hook, fn) => {
        listeners.set(hook, [...(listeners.get(hook) ?? []), fn as Listener]);
        return 1;
      },
    },
    deps,
  );
  const call = (hook: string, ...args: unknown[]) => {
    for (const fn of listeners.get(hook) ?? []) fn(...args);
  };
  return { world, deps, draw, load, askGm, call };
}

function render(ctx: ReturnType<typeof setup>, editable = true) {
  const { character } = characterWithFacility(ctx.world);
  const tab = new FakeTab();
  const app = { actor: character, isEditable: editable, render: vi.fn() };
  const element = {
    querySelector: (s: string) =>
      s === '.tab[data-tab="bastion"]' ? tab : null,
  };
  ctx.call("renderCharacterActorSheet", app, element);
  return { character, tab, app };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe("installSheetControls", () => {
  it("hides dnd5e's lists and roster and draws the module's middle after them", async () => {
    // Arrange
    const ctx = setup();

    // Act
    const { character, tab } = render(ctx);
    await flush();

    // Assert
    expect(tab.contents.hidden).toBe(true);
    expect(tab.roster.hidden).toBe(true);
    expect(tab.section?.where).toBe("afterend");
    expect(ctx.draw).toHaveBeenCalledWith(
      tab.section,
      character,
      expect.objectContaining({ editable: true, native: false, name: "Hero" }),
      expect.anything(),
    );
  });

  it("puts only the card above dnd5e's lists when they are asked for", async () => {
    const ctx = setup({ ...DEFAULT_SETTINGS, nativeFacilityLists: true });

    const { tab } = render(ctx, false);
    await flush();

    expect(tab.contents.hidden).toBe(false);
    expect(tab.roster.hidden).toBe(true);
    expect(tab.section?.where).toBe("beforebegin");
    expect(ctx.draw.mock.calls[0]?.[2]).toMatchObject({
      editable: false,
      native: true,
    });
  });

  it("leaves dnd5e's tab alone for someone who can't manage the bastion", async () => {
    const ctx = setup();
    Object.assign(ctx.deps, { canManage: () => false });

    const { tab } = render(ctx);
    await flush();

    expect(tab.contents.hidden).toBe(false);
    expect(ctx.load).not.toHaveBeenCalled();
  });

  it("hands the chunk Pay and Maintain as requests to the GM's client", async () => {
    // Arrange
    const ctx = setup();
    const { character } = render(ctx);
    await flush();
    const handed = ctx.draw.mock.calls[0]?.[3] as {
      pay(c: unknown, id: string): Promise<void>;
      maintain(c: unknown): Promise<void>;
    };

    // Act
    await handed.pay(character, "e1");
    await handed.maintain(character);

    // Assert
    expect(ctx.askGm).toHaveBeenCalledWith("settleEntry", {
      characterUuid: character.uuid,
      entryId: "e1",
      how: "pay",
    });
    expect(ctx.askGm).toHaveBeenCalledWith("maintain", {
      characterUuid: character.uuid,
    });
  });

  it("redraws a drawn tab when documents change, and forgets one dnd5e replaced", async () => {
    // Arrange
    const ctx = setup();
    const { tab } = render(ctx);
    await flush();

    // Act
    ctx.call("updateActor", {}, {});
    await flush();
    tab.section?.remove();
    ctx.call("updateItem", {}, {});
    await new Promise((resolve) => setTimeout(resolve, 1100));

    // Assert
    expect(ctx.draw).toHaveBeenCalledTimes(2);
  });

  it("renders dnd5e's sheet again when the lists setting changes", async () => {
    // Arrange
    let native = false;
    const ctx = setup();
    Object.assign(ctx.deps, {
      settings: () => ({ ...DEFAULT_SETTINGS, nativeFacilityLists: native }),
    });
    const { app } = render(ctx);
    await flush();

    // Act
    native = true;
    ctx.call("updateSetting", {}, {});
    await flush();

    // Assert
    expect(app.render).toHaveBeenCalledTimes(1);
  });
});
