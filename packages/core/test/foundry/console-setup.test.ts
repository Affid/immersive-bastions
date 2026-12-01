import { describe, expect, it } from "vitest";
import {
  readSetupFacts,
  type PackFacts,
  type SetupSource,
} from "../../src/foundry/console-setup.ts";

const pack = (patch: Partial<PackFacts> = {}): PackFacts => ({
  name: "Dungeon Master's Guide: Bastions",
  facilities: true,
  browsed: true,
  playersOpen: true,
  ...patch,
});

const source = (patch: Partial<SetupSource> = {}): SetupSource => ({
  bastionsOn: () => true,
  calendar: () => false,
  turnDays: () => 7,
  itemPacks: () => [pack()],
  worldFacilities: () => false,
  dmgOff: () => false,
  eventTable: () => "Compendium.dmg.tables.RollTable.events",
  confirmEvents: () => true,
  tableName: () => Promise.resolve("Bastion Events"),
  ...patch,
});

describe("readSetupFacts", () => {
  it("reads dnd5e's settings and the module's", async () => {
    // Act
    const facts = await readSetupFacts(
      source({
        bastionsOn: () => false,
        calendar: () => true,
        turnDays: () => 10,
        confirmEvents: () => false,
      }),
    );

    // Assert
    expect(facts).toMatchObject({
      bastionsOn: false,
      calendar: true,
      turnDays: 10,
      confirmEvents: false,
      eventTable: { kind: "table", name: "Bastion Events" },
    });
  });

  it("sorts compendiums with facilities by who can find them", async () => {
    // Act
    const facts = await readSetupFacts(
      source({
        itemPacks: () => [
          pack({ name: "Open" }),
          pack({ name: "Hidden", playersOpen: false }),
          pack({ name: "Left out", browsed: false }),
          pack({ name: "Spells", facilities: false }),
        ],
        worldFacilities: () => true,
        dmgOff: () => true,
      }),
    );

    // Assert
    expect(facts.facilities).toEqual({
      open: ["Open"],
      hidden: ["Hidden"],
      excluded: ["Left out"],
      worldItems: true,
      dmgOff: true,
    });
  });

  it("uses the module's own roll when no table is set", async () => {
    // Act
    const facts = await readSetupFacts(source({ eventTable: () => "" }));

    // Assert
    expect(facts.eventTable).toEqual({ kind: "own" });
  });

  it("says a table is missing when it doesn't load or isn't a table", async () => {
    // Act
    const gone = await readSetupFacts(
      source({ tableName: () => Promise.resolve(undefined) }),
    );
    const failed = await readSetupFacts(
      source({ tableName: () => Promise.reject(new Error("no pack")) }),
    );

    // Assert
    expect(gone.eventTable).toEqual({ kind: "missing" });
    expect(failed.eventTable).toEqual({ kind: "missing" });
  });
});
