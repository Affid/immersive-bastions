import { describe, expect, it } from "vitest";
import {
  checkSetup,
  isSetupFix,
  setupShown,
  type SetupFacts,
} from "../../src/domain/setup-check.ts";

const facts = (patch: Partial<SetupFacts> = {}): SetupFacts => ({
  bastionsOn: true,
  turnDays: 7,
  calendar: false,
  facilities: {
    open: ["Bastions"],
    hidden: [],
    excluded: [],
    worldItems: false,
    dmgOff: false,
  },
  eventTable: { kind: "table", name: "Bastion Events" },
  confirmEvents: true,
  ...patch,
});

const facilities = (patch: Partial<SetupFacts["facilities"]>) =>
  facts({ facilities: { ...facts().facilities, open: [], ...patch } });

const line = (f: SetupFacts, key: string) => {
  const found = checkSetup(f).lines.find((l) => l.key === key);
  if (!found) throw new Error(`No line ${key}`);
  return found;
};

describe("checkSetup", () => {
  it("has five lines, all ready in a world set up for bastions", () => {
    // Act
    const check = checkSetup(facts());

    // Assert
    expect(check.lines.map((l) => l.key)).toEqual([
      "bastions",
      "turns",
      "facilities",
      "events",
      "confirm",
    ]);
    expect(check.lines.every((l) => l.state === "ready")).toBe(true);
    expect(check.ready).toBe(5);
    expect(check.canFinish).toBe(true);
  });

  it("asks for bastions to be turned on in dnd5e's own window", () => {
    // Act
    const bastions = line(facts({ bastionsOn: false }), "bastions");

    // Assert
    expect(bastions).toEqual({
      key: "bastions",
      state: "todo",
      message: "off",
      data: {},
      fixes: ["bastionConfig"],
    });
    expect(checkSetup(facts({ bastionsOn: false })).canFinish).toBe(false);
  });

  it("states the turn length, with or without dnd5e's calendar", () => {
    // Act
    const manual = line(facts({ turnDays: 10 }), "turns");
    const calendar = line(facts({ calendar: true }), "turns");

    // Assert
    expect(manual).toMatchObject({
      state: "ready",
      message: "manual",
      data: { days: "10" },
      fixes: ["bastionConfig", "calendarConfig"],
    });
    expect(calendar).toMatchObject({
      message: "calendar",
      data: { days: "7" },
    });
  });

  it("names up to three compendiums that hold facilities", () => {
    // Act
    const found = line(
      facilities({ open: ["Bastions", "Homebrew", "Extra", "Fourth"] }),
      "facilities",
    );

    // Assert
    expect(found).toMatchObject({
      state: "ready",
      message: "found",
      data: { names: "Bastions, Homebrew, Extra" },
      fixes: [],
    });
  });

  it("points to dnd5e's sources when the browser leaves the facilities out", () => {
    // Act
    const excluded = line(facilities({ excluded: ["Bastions"] }), "facilities");

    // Assert
    expect(excluded).toMatchObject({
      state: "todo",
      message: "excluded",
      data: { names: "Bastions" },
      fixes: ["packSources"],
    });
  });

  it("warns when players can't open the compendium that holds facilities", () => {
    // Act
    const hidden = line(facilities({ hidden: ["Bastions"] }), "facilities");

    // Assert
    expect(hidden).toMatchObject({
      state: "check",
      message: "hidden",
      data: { names: "Bastions" },
      fixes: [],
    });
  });

  it("points to Manage Modules when the DMG module is installed but off", () => {
    // Act
    const off = line(
      facilities({ dmgOff: true, worldItems: true }),
      "facilities",
    );

    // Assert
    expect(off).toMatchObject({
      state: "todo",
      message: "dmgOff",
      fixes: ["manageModules"],
    });
  });

  it("offers the module's facility items when the world's own aren't in dnd5e's browser", () => {
    // Act
    const world = line(facilities({ worldItems: true }), "facilities");

    // Assert
    expect(world).toMatchObject({
      state: "check",
      message: "worldOnly",
      fixes: ["makeFacilities"],
    });
  });

  it("offers the module's facility items first, then creating one, when there are none", () => {
    // Act
    const none = line(facilities({}), "facilities");

    // Assert
    expect(none).toMatchObject({
      state: "todo",
      message: "none",
      fixes: ["makeFacilities", "createFacility"],
    });
  });

  it("names the events table, or the module's own roll", () => {
    // Act
    const table = line(facts(), "events");
    const own = line(facts({ eventTable: { kind: "own" } }), "events");

    // Assert
    expect(table).toMatchObject({
      state: "ready",
      message: "table",
      data: { name: "Bastion Events" },
      fixes: [],
    });
    expect(own).toMatchObject({ state: "ready", message: "own", fixes: [] });
  });

  it("warns about an events table that can't be found, which doesn't block Done", () => {
    // Act
    const f = facts({ eventTable: { kind: "missing" } });

    // Assert
    expect(line(f, "events")).toMatchObject({
      state: "check",
      message: "missing",
      fixes: ["moduleSettings", "ownRoll"],
    });
    expect(checkSetup(f).canFinish).toBe(true);
    expect(checkSetup(f).ready).toBe(4);
  });

  it("offers to turn Confirm event effects the other way", () => {
    // Act
    const on = line(facts(), "confirm");
    const off = line(facts({ confirmEvents: false }), "confirm");

    // Assert
    expect(on).toMatchObject({
      state: "ready",
      message: "on",
      fixes: ["confirmOff"],
    });
    expect(off).toMatchObject({
      state: "ready",
      message: "off",
      fixes: ["confirmOn"],
    });
  });
});

describe("setupShown", () => {
  it("shows the checklist until a GM finished it", () => {
    expect(setupShown(checkSetup(facts()), false)).toBe(true);
    expect(setupShown(checkSetup(facts()), true)).toBe(false);
  });

  it("shows it again by itself while a line is To do", () => {
    expect(setupShown(checkSetup(facts({ bastionsOn: false })), true)).toBe(
      true,
    );
  });

  it("stays hidden for a warning", () => {
    const f = facts({ eventTable: { kind: "missing" } });
    expect(setupShown(checkSetup(f), true)).toBe(false);
  });
});

describe("isSetupFix", () => {
  it("knows the fixes the checklist offers, and nothing else", () => {
    expect(isSetupFix("confirmOff")).toBe(true);
    expect(isSetupFix("deleteWorld")).toBe(false);
    expect(isSetupFix(undefined)).toBe(false);
  });
});
