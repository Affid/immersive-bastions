import { describe, expect, it } from "vitest";
import {
  forecastBastion,
  forecastRoom,
  tradeGold,
  type BastionInput,
  type FacilityInput,
} from "../../src/domain/forecast.ts";
import type { Ledger, LedgerEntry } from "../../src/domain/ledger.ts";
import { NEW_TURN, PRESENT } from "../../src/domain/turn-mode.ts";

const room = (patch: Partial<FacilityInput> = {}): FacilityInput => ({
  id: "f1",
  name: "Smithy",
  special: true,
  disabled: false,
  awaitingPayment: false,
  lockedResults: false,
  progress: { value: 0, max: null, order: "" },
  craft: null,
  ...patch,
});

const entry = (patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "e1",
  facilityId: "f1",
  source: "order",
  order: "craft",
  amountGp: 50,
  status: "awaiting",
  createdAt: 0,
  ...patch,
});

const ledgerOf = (...entries: LedgerEntry[]): Ledger =>
  Object.fromEntries(entries.map((e) => [e.id, e]));

describe("forecastRoom", () => {
  it("repairs a damaged room and pauses its order", () => {
    // Arrange
    const input = room({
      disabled: true,
      progress: { value: 3, max: 7, order: "craft" },
    });

    // Act
    const forecast = forecastRoom(input, 7, {});

    // Assert
    expect(forecast.outcome).toEqual({ kind: "repair", paused: "craft" });
  });

  it("repairs a damaged room with nothing to pause", () => {
    const forecast = forecastRoom(room({ disabled: true }), 7, {});

    expect(forecast.outcome).toEqual({ kind: "repair", paused: "" });
  });

  it("counts a special room without an order as Maintain", () => {
    const forecast = forecastRoom(room(), 7, {});

    expect(forecast.outcome).toEqual({ kind: "idle", maintain: true });
  });

  it("leaves a basic room without an order idle", () => {
    const forecast = forecastRoom(room({ special: false }), 7, {});

    expect(forecast.outcome).toEqual({ kind: "idle", maintain: false });
  });

  it("treats an order name without a length as no order, as dnd5e does", () => {
    const input = room({ progress: { value: 0, max: 0, order: "craft" } });

    expect(forecastRoom(input, 7, {}).outcome.kind).toBe("idle");
  });

  it("makes no progress while the order waits for payment", () => {
    // Arrange: the module holds the room before dnd5e sees it, even damaged
    const input = room({
      awaitingPayment: true,
      disabled: true,
      progress: { value: 0, max: 7, order: "craft" },
    });

    // Act
    const forecast = forecastRoom(input, 7, {});

    // Assert
    expect(forecast.outcome).toEqual({ kind: "awaiting", order: "craft" });
  });

  it("marks a room holding unpaid finished work as locked", () => {
    const forecast = forecastRoom(room({ lockedResults: true }), 7, {});

    expect(forecast.locked).toBe(true);
    expect(forecast.outcome.kind).toBe("idle");
  });

  it("counts the days left of an order that isn't done in time", () => {
    const input = room({ progress: { value: 7, max: 21, order: "research" } });

    const forecast = forecastRoom(input, 7, {});

    expect(forecast.outcome).toEqual({
      kind: "progress",
      order: "research",
      daysLeft: 7,
    });
  });

  it("completes a craft order with its item and quantity", () => {
    // Arrange
    const input = room({
      progress: { value: 7, max: 14, order: "craft" },
      craft: { itemName: "Longsword", quantity: 2 },
    });

    // Act
    const forecast = forecastRoom(input, 7, {});

    // Assert
    expect(forecast.outcome).toEqual({
      kind: "complete",
      order: "craft",
      items: [{ name: "Longsword", quantity: 2 }],
      gold: 0,
      owedGp: 0,
    });
  });

  it("completes an order early in the turn, losing the extra days", () => {
    const input = room({ progress: { value: 6, max: 7, order: "research" } });

    expect(forecastRoom(input, 7, {}).outcome.kind).toBe("complete");
  });

  it("completes a harvest with its item", () => {
    const input = room({
      progress: { value: 0, max: 7, order: "harvest" },
      craft: { itemName: "Potion of Healing", quantity: 1 },
    });

    const outcome = forecastRoom(input, 7, {}).outcome;

    expect(outcome).toMatchObject({
      items: [{ name: "Potion of Healing", quantity: 1 }],
    });
  });

  it("completes other orders without items", () => {
    const input = room({
      progress: { value: 0, max: 7, order: "enlarge" },
      craft: { itemName: "Leftover", quantity: 1 },
    });

    expect(forecastRoom(input, 7, {}).outcome).toMatchObject({
      kind: "complete",
      order: "enlarge",
      items: [],
    });
  });

  it("completes a sale with the gold it brings", () => {
    // Arrange
    const input = room({
      progress: { value: 0, max: 7, order: "trade" },
      trade: {
        operation: "sell",
        value: 100,
        creatures: 0,
        stock: 300,
        profit: 20,
      },
    });

    // Act
    const outcome = forecastRoom(input, 7, {}).outcome;

    // Assert
    expect(outcome).toMatchObject({ kind: "complete", gold: 120 });
  });

  it("says what the results will wait for when they're paid on completion", () => {
    // Arrange
    const input = room({
      progress: { value: 0, max: 7, order: "craft" },
      craft: { itemName: "Shield", quantity: 1 },
    });
    const ledger = ledgerOf(
      entry({ id: "old", status: "locked", order: "research", amountGp: 5 }),
      entry({ id: "due", status: "locked", order: "craft", amountGp: 40 }),
    );

    // Act
    const outcome = forecastRoom(input, 7, ledger).outcome;

    // Assert
    expect(outcome).toMatchObject({ kind: "complete", owedGp: 40 });
  });

  it("uses the turn's length in days", () => {
    const input = room({ progress: { value: 0, max: 14, order: "research" } });

    expect(forecastRoom(input, 10, {}).outcome).toMatchObject({
      daysLeft: 4,
    });
  });

  it("keeps the room's id and name", () => {
    expect(forecastRoom(room(), 7, {})).toMatchObject({
      id: "f1",
      name: "Smithy",
    });
  });
});

describe("tradeGold", () => {
  const sale = {
    operation: "sell" as const,
    value: 100,
    creatures: 0,
    stock: 300,
    profit: 0,
  };

  it("sells no more goods than the stock holds", () => {
    expect(tradeGold({ ...sale, stock: 60, profit: 50 })).toBe(90);
  });

  it("sells creatures at their value, whatever the stock", () => {
    expect(tradeGold({ ...sale, stock: 0, creatures: 2, profit: 10 })).toBe(
      110,
    );
  });

  it("rounds the profit down", () => {
    expect(tradeGold({ ...sale, value: 15, profit: 10 })).toBe(16);
  });

  it("brings no gold from buying or from nothing pending", () => {
    expect(tradeGold({ ...sale, operation: "buy" })).toBe(0);
    expect(tradeGold({ ...sale, operation: null })).toBe(0);
    expect(tradeGold({ ...sale, value: null })).toBe(0);
  });
});

const bastion = (patch: Partial<BastionInput> = {}): BastionInput => ({
  record: NEW_TURN,
  presence: PRESENT,
  options: {
    autoMaintain: true,
    rollOnAutoMaintain: true,
    neglect: true,
    ownerLevel: 9,
  },
  eventRolled: false,
  abandoned: false,
  ledger: {},
  undelivered: 0,
  facilities: [],
  days: 7,
  ...patch,
});

describe("forecastBastion", () => {
  it("says an undecided turn will Maintain and roll, per the settings", () => {
    const forecast = forecastBastion(bastion());

    expect(forecast).toMatchObject({
      mode: "undecided",
      maintains: true,
      rollsEvent: true,
    });
  });

  it("says an undecided turn stays without Maintain when that's off", () => {
    const options = {
      autoMaintain: false,
      rollOnAutoMaintain: true,
      neglect: true,
      ownerLevel: 9,
    };

    const forecast = forecastBastion(bastion({ options }));

    expect(forecast).toMatchObject({ maintains: false, rollsEvent: false });
  });

  it("doesn't roll again once this turn's event was rolled", () => {
    // Arrange: the GM's state says the event is rolled, the flag doesn't
    const record = { ...NEW_TURN, mode: "maintain" as const };

    // Act
    const forecast = forecastBastion(bastion({ record, eventRolled: true }));

    // Assert
    expect(forecast).toMatchObject({
      maintains: true,
      rollsEvent: false,
      eventRolled: true,
    });
  });

  it("counts a rolled event from the turn record too", () => {
    const record = {
      ...NEW_TURN,
      mode: "maintain" as const,
      eventRolled: true,
    };

    expect(forecastBastion(bastion({ record })).eventRolled).toBe(true);
  });

  it("rolls nothing for an abandoned bastion", () => {
    const forecast = forecastBastion(bastion({ abandoned: true }));

    expect(forecast).toMatchObject({ abandoned: true, rollsEvent: false });
  });

  it("gives an Orders turn no Maintain and no roll", () => {
    const record = { ...NEW_TURN, mode: "orders" as const };

    expect(forecastBastion(bastion({ record }))).toMatchObject({
      maintains: false,
      rollsEvent: false,
    });
  });

  it("warns before the hirelings leave an owner out of commission", () => {
    // Arrange: level 5, three idle turns; the next makes four
    const presence = { ...PRESENT, outOfCommission: true };
    const record = { ...NEW_TURN, idleTurns: 3 };
    const options = {
      autoMaintain: true,
      rollOnAutoMaintain: true,
      neglect: true,
      ownerLevel: 5,
    };

    // Act
    const forecast = forecastBastion(bastion({ presence, record, options }));

    // Assert
    expect(forecast).toMatchObject({
      presence,
      idleTurns: 4,
      neglect: "warn",
    });
  });

  it("totals the unpaid entries and leaves settled ones out", () => {
    // Arrange
    const ledger = ledgerOf(
      entry({ id: "a", amountGp: 50 }),
      entry({ id: "b", status: "locked", amountGp: 30 }),
      entry({ id: "c", status: "paid", amountGp: 999 }),
    );

    // Act
    const forecast = forecastBastion(bastion({ ledger }));

    // Assert
    expect(forecast.unpaid).toEqual({ count: 2, totalGp: 80 });
  });

  it("counts rooms holding locked results and unfinished deliveries", () => {
    // Arrange
    const facilities = [
      room({ id: "a", lockedResults: true }),
      room({ id: "b" }),
      room({ id: "c", lockedResults: true }),
    ];

    // Act
    const forecast = forecastBastion(bastion({ facilities, undelivered: 1 }));

    // Assert
    expect(forecast).toMatchObject({ locked: 2, undelivered: 1 });
    expect(forecast.rooms.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("forecasts each room with the turn's length and the ledger", () => {
    // Arrange
    const facilities = [
      room({ progress: { value: 0, max: 7, order: "craft" } }),
    ];
    const ledger = ledgerOf(entry({ status: "locked", amountGp: 25 }));

    // Act
    const forecast = forecastBastion(bastion({ facilities, ledger, days: 7 }));

    // Assert
    expect(forecast.rooms[0]?.outcome).toMatchObject({
      kind: "complete",
      owedGp: 25,
    });
  });
});
