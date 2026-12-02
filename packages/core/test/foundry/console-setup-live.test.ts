import { afterEach, describe, expect, it, vi } from "vitest";
import { liveConsoleSetup } from "../../src/foundry/console-setup-live.ts";
import type { FoundryPort } from "../../src/foundry/port.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";

const M = "immersive-bastions";

interface PackStub {
  documentName: string;
  title: string;
  metadata: { packageName: string; packageType: string };
  ownership: Record<string, string>;
  index: { type: string }[];
}

const dmgPack = (patch: Partial<PackStub> = {}): PackStub => ({
  documentName: "Item",
  title: "Bastions",
  metadata: { packageName: "dnd-dungeon-masters-guide", packageType: "module" },
  ownership: { PLAYER: "OBSERVER", ASSISTANT: "OWNER" },
  index: [{ type: "facility" }],
  ...patch,
});

function stubFoundry(
  options: {
    packs?: PackStub[];
    dmgActive?: boolean | undefined;
    sourceEnabled?: (pack: PackStub) => boolean;
    stored?: Record<string, unknown>;
  } = {},
) {
  const stored: Record<string, unknown> = {
    "dnd5e.bastionConfiguration": { enabled: true },
    "dnd5e.calendarConfig": { enabled: false },
    ...options.stored,
  };
  const rendered: string[] = [];
  const renderable = (name: string) =>
    class {
      render(opts: object) {
        rendered.push(`${name}:${JSON.stringify(opts)}`);
        return this;
      }
    };
  const sheet = {
    render: vi.fn(() => Promise.resolve()),
    changeTab: vi.fn(),
  };
  const set = vi.fn((ns: string, key: string, value: unknown) => {
    stored[`${ns}.${key}`] = value;
    return Promise.resolve(value);
  });
  const createDialog = vi.fn(() => Promise.resolve(null));
  const dmg =
    options.dmgActive === undefined
      ? undefined
      : { active: options.dmgActive, title: "Dungeon Master's Guide" };
  vi.stubGlobal("game", {
    settings: {
      get: (ns: string, key: string) => stored[`${ns}.${key}`],
      set,
      menus: {
        get: (key: string) => {
          if (key === "dnd5e.bastionConfiguration")
            return { type: renderable("bastion") };
          if (key === `${M}.facilityItemsMenu`)
            return { type: renderable("facilityItems") };
          return undefined;
        },
      },
      sheet,
    },
    packs: options.packs ?? [dmgPack()],
    items: [{ type: "weapon" }],
    modules: {
      get: (id: string) =>
        id === "dnd-dungeon-masters-guide" ? dmg : undefined,
    },
    system: { title: "D&D Fifth Edition" },
  });
  vi.stubGlobal("dnd5e", {
    applications: {
      settings: {
        CompendiumBrowserSettingsConfig: {
          isSourceEnabled: options.sourceEnabled ?? (() => true),
        },
      },
    },
  });
  vi.stubGlobal("foundry", {
    applications: {
      sidebar: { apps: { ModuleManagement: renderable("modules") } },
    },
  });
  vi.stubGlobal("CONFIG", { Item: { documentClass: { createDialog } } });
  return { rendered, sheet, set, createDialog, stored };
}

const portWith = (sheet: object) =>
  ({
    turnDays: () => 7,
    fromUuidSync: (uuid: string) => (uuid === "Actor.kira" ? { sheet } : null),
  }) as unknown as FoundryPort;

const port = (
  table: unknown = { documentName: "RollTable", name: "Bastion Events" },
) =>
  ({
    turnDays: () => 7,
    fromUuid: () => Promise.resolve(table),
  }) as unknown as FoundryPort;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveConsoleSetup", () => {
  it("reads dnd5e's settings, the compendiums and the events table", async () => {
    // Arrange
    stubFoundry({ dmgActive: true });

    // Act
    const facts = await liveConsoleSetup(
      port(),
      () => DEFAULT_SETTINGS,
    ).facts();

    // Assert
    expect(facts).toEqual({
      bastionsOn: true,
      turnDays: 7,
      calendar: false,
      facilities: {
        open: ["Dungeon Master's Guide: Bastions"],
        hidden: [],
        excluded: [],
        worldItems: false,
        dmgOff: false,
      },
      eventTable: { kind: "table", name: "Bastion Events" },
      confirmEvents: true,
    });
  });

  it("sees the DMG module off, compendiums hidden from players or left out", async () => {
    // Arrange
    stubFoundry({
      dmgActive: false,
      packs: [
        dmgPack({ title: "GM only", ownership: { ASSISTANT: "OWNER" } }),
        dmgPack({ title: "Left out" }),
        dmgPack({
          title: "World",
          metadata: { packageName: "w", packageType: "world" },
        }),
        dmgPack({ documentName: "Actor", title: "Actors" }),
      ],
      sourceEnabled: (p) => p.title !== "Left out",
    });

    // Act
    const facts = await liveConsoleSetup(
      port({ documentName: "Scene" }),
      () => DEFAULT_SETTINGS,
    ).facts();

    // Assert
    expect(facts.facilities).toEqual({
      open: ["World"],
      hidden: ["Dungeon Master's Guide: GM only"],
      excluded: ["Dungeon Master's Guide: Left out"],
      worldItems: false,
      dmgOff: true,
    });
    expect(facts.eventTable).toEqual({ kind: "missing" });
  });

  it("remembers Done in the module's hidden setting", async () => {
    // Arrange
    const { stored } = stubFoundry();
    const setup = liveConsoleSetup(port(), () => DEFAULT_SETTINGS);

    // Act
    const before = setup.done();
    await setup.finish();

    // Assert
    expect(before).toBe(false);
    expect(stored[`${M}.setupDone`]).toBe(true);
    expect(setup.done()).toBe(true);
  });

  it("opens dnd5e's and Foundry's own windows", async () => {
    // Arrange
    const { rendered, sheet, createDialog } = stubFoundry();
    const setup = liveConsoleSetup(port(), () => DEFAULT_SETTINGS);

    // Act
    await setup.fix("bastionConfig");
    await setup.fix("calendarConfig");
    await setup.fix("manageModules");
    await setup.fix("moduleSettings");
    await setup.fix("createFacility");
    await setup.fix("makeFacilities");

    // Assert
    expect(rendered).toEqual([
      'bastion:{"force":true}',
      'modules:{"force":true}',
      'facilityItems:{"force":true}',
    ]);
    expect(sheet.render).toHaveBeenCalledWith({ force: true });
    expect(sheet.changeTab).toHaveBeenCalledWith(M, "categories");
    expect(createDialog).toHaveBeenCalledWith({ type: "facility" });
  });

  it("changes only the module's own settings", async () => {
    // Arrange
    const { set } = stubFoundry();
    const setup = liveConsoleSetup(port(), () => DEFAULT_SETTINGS);

    // Act
    await setup.fix("ownRoll");
    await setup.fix("confirmOff");
    await setup.fix("confirmOn");

    // Assert
    expect(set.mock.calls).toEqual([
      [M, "eventTable", ""],
      [M, "confirmEvents", false],
      [M, "confirmEvents", true],
    ]);
  });

  it("opens a character's sheet on dnd5e's Bastion tab", async () => {
    // Arrange
    stubFoundry();
    const sheet = {
      render: vi.fn(() => Promise.resolve()),
      changeTab: vi.fn(),
    };
    const setup = liveConsoleSetup(portWith(sheet), () => DEFAULT_SETTINGS);

    // Act
    await setup.openSheet("Actor.kira");
    await setup.openSheet("Actor.gone");

    // Assert
    expect(sheet.render).toHaveBeenCalledTimes(1);
    expect(sheet.render).toHaveBeenCalledWith({ force: true });
    expect(sheet.changeTab).toHaveBeenCalledWith("bastion", "primary");
  });
});
