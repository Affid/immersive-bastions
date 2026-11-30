import { describe, expect, it } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import {
  consoleRows,
  readFacility,
  readForecast,
  type ForecastDeps,
} from "../../src/foundry/forecast-read.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  DEFAULT_SETTINGS,
  type ModuleSettings,
} from "../../src/foundry/settings.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

async function setup(settings: Partial<ModuleSettings> = {}) {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const deps: ForecastDeps = {
    port: world.port,
    settings: () => ({ ...DEFAULT_SETTINGS, ...settings }),
    gm: memoryGmState(),
  };
  return { world, character, facility, bastion, deps };
}

describe("readFacility", () => {
  it("reads the craft item's name and the room's holds", async () => {
    // Arrange
    const { world, facility, bastion } = await setup();
    world.documents.set("Item.sword", { name: "Longsword" });
    await facility.update({
      system: {
        progress: { value: 2, max: 7, order: "craft" },
        craft: { item: "Item.sword", quantity: 3 },
        disabled: true,
      },
    });
    await bastion.setFlag(
      M,
      "ledger.e1",
      createEntry({
        id: "e1",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 10,
        status: "awaiting",
        createdAt: 0,
      }),
    );

    // Act
    const input = readFacility(facility as unknown as FacilityItem, world.port);

    // Assert
    expect(input).toEqual({
      id: facility.id,
      name: "Smithy",
      special: true,
      disabled: true,
      awaitingPayment: true,
      lockedResults: false,
      progress: { value: 2, max: 7, order: "craft" },
      craft: { itemName: "Longsword", quantity: 3 },
    });
  });

  it("names a craft item it can't find, and skips an empty one", async () => {
    // Arrange
    const { world, facility } = await setup();
    await facility.update({ system: { craft: { item: "Item.gone" } } });
    const missing = readFacility(
      facility as unknown as FacilityItem,
      world.port,
    );
    await facility.update({ system: { craft: { item: null } } });

    // Act
    const empty = readFacility(facility as unknown as FacilityItem, world.port);

    // Assert
    expect(missing.craft?.itemName).toBe(`${M}.console.unknownItem`);
    expect(empty.craft).toBeNull();
  });

  it("reads a pending sale", async () => {
    // Arrange
    const { world, facility } = await setup();
    await facility.update({
      system: {
        type: { value: "basic", subtype: "" },
        trade: {
          pending: { operation: "sell", value: 40, creatures: ["Actor.a"] },
          stock: { value: 10 },
          profit: 20,
        },
      },
    });

    // Act
    const input = readFacility(facility as unknown as FacilityItem, world.port);

    // Assert
    expect(input.special).toBe(false);
    expect(input.trade).toEqual({
      operation: "sell",
      value: 40,
      creatures: 1,
      stock: 10,
      profit: 20,
    });
  });

  it("reads odd trade data as nothing pending", async () => {
    // Arrange
    const { world, facility } = await setup();
    await facility.update({
      system: { trade: { pending: { operation: "steal", value: "x" } } },
    });

    // Act
    const input = readFacility(facility as unknown as FacilityItem, world.port);

    // Assert
    expect(input.trade).toEqual({
      operation: null,
      value: null,
      creatures: 0,
      stock: 0,
      profit: 0,
    });
  });
});

describe("readForecast", () => {
  it("forecasts the bastion from its flags and the GM's state", async () => {
    // Arrange
    const { character, bastion, deps } = await setup({
      autoMaintain: false,
    });
    await bastion.setFlag(M, "turnRecord", {
      mode: "maintain",
      eventRolled: false,
      idleTurns: 0,
    });
    await bastion.setFlag(M, "ledger", {
      e1: {
        id: "e1",
        facilityId: "x",
        source: "order",
        amountGp: 30,
        status: "awaiting",
        createdAt: 0,
      },
    });
    // A held event waits for the GM, not the owner: not counted here.
    await bastion.setFlag(M, "eventChoices", {
      d: { id: "d", kind: "discovery", turn: 1 },
      h: { id: "h", kind: "held", turn: 1, event: "attack" },
    });
    await deps.gm.update(bastion.id, { turn: 4, rolledFor: 4 });

    // Act
    const forecast = readForecast(character, deps);

    // Assert
    expect(forecast).toMatchObject({
      mode: "maintain",
      maintains: true,
      eventRolled: true,
      rollsEvent: false,
      unpaid: { count: 1, totalGp: 30 },
      choices: 1,
    });
    expect(forecast?.rooms).toHaveLength(1);
  });

  it("uses the GM's neglect count, the owner's level and absence", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    character.system.details = { level: 5 };
    await deps.gm.update(bastion.id, {
      outOfCommission: true,
      idleTurns: 3,
      abandoned: false,
    });

    // Act
    const forecast = readForecast(character, deps);

    // Assert
    expect(forecast).toMatchObject({ idleTurns: 4, neglect: "warn" });
    expect(forecast?.presence.outOfCommission).toBe(true);
  });

  it("counts rooms whose results aren't delivered yet", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await bastion.setFlag(M, "deliveries", {
      [facility.id]: {
        k1: {
          order: "craft",
          completedAt: 1,
          before: { value: 0, max: 7, order: "craft" },
          items: [],
          gold: 0,
        },
      },
    });

    // Act
    const forecast = readForecast(character, deps);

    // Assert
    expect(forecast?.undelivered).toBe(1);
  });

  it("returns nothing for a character without a bastion actor", async () => {
    const { world, deps } = await setup();
    const loner = new FakeActor({ name: "Loner", type: "character" });
    world.actors.push(loner);

    expect(readForecast(loner, deps)).toBeUndefined();
  });
});

describe("consoleRows", () => {
  it("lists characters with facilities by name, each with its forecast", async () => {
    // Arrange
    const { world, deps } = await setup();
    const other = characterWithFacility(world).character;
    other.name = "Aria";
    await ensureStorage(world, other);
    world.actors.push(new FakeActor({ name: "No rooms", type: "character" }));

    // Act
    const rows = consoleRows(deps);

    // Assert
    expect(rows.map((r) => r.name)).toEqual(["Aria", "Hero"]);
    expect(rows[0]?.uuid).toBe(other.uuid);
    expect(rows.every((r) => r.forecast !== undefined)).toBe(true);
  });

  it("keeps a character whose bastion isn't set up, without a forecast", async () => {
    // Arrange
    const { world, deps } = await setup();
    const fresh = characterWithFacility(world).character;
    fresh.name = "Fresh";

    // Act
    const rows = consoleRows(deps);

    // Assert
    expect(rows.find((r) => r.name === "Fresh")?.forecast).toBeUndefined();
  });
});
