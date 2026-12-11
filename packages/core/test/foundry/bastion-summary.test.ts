import { describe, expect, it } from "vitest";
import { createEntry } from "../../src/domain/ledger.ts";
import { summarize } from "../../src/domain/next-steps.ts";
import { readBastionState } from "../../src/foundry/bastion-summary.ts";
import type { ForecastDeps } from "../../src/foundry/forecast-read.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import {
  characterWithFacility,
  ensureStorage,
  fakeWorld,
  type FakeActor,
  type FakeItem,
} from "../fakes.ts";

const M = "immersive-bastions";

/** dnd5e's activities on a facility, as a collection with `values()`. */
function withOrders(facility: FakeItem, orders: readonly string[]): void {
  const list = orders.map((order, i) => ({
    id: `a${String(i)}`,
    type: "order",
    order,
  }));
  facility.system.activities = { values: () => list.values() };
}

/** A book room made by hand, as the book's item would be, idle. */
function bookRoom(
  character: FakeActor,
  kind: string,
  orders: readonly string[],
  progress: object = {},
): FakeItem {
  const item = character.addItem({
    name: kind,
    type: "facility",
    system: {
      type: { value: "special", subtype: "" },
      identifier: kind,
      progress: { value: 0, max: null, order: "", paid: false, ...progress },
      craft: { item: null, quantity: 1 },
      disabled: false,
      size: "vast",
    },
  });
  withOrders(item, orders);
  return item;
}

/** The state read, with its steps worked out as the chunks do. */
function state(...args: Parameters<typeof readBastionState>) {
  const read = readBastionState(...args);
  return read ? summarize(read) : undefined;
}

async function setup() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world);
  withOrders(facility, ["craft"]);
  const bastion = await ensureStorage(world, character);
  const deps: ForecastDeps = {
    port: world.port,
    settings: () => DEFAULT_SETTINGS,
    gm: memoryGmState(),
  };
  return { world, character, facility, bastion, deps };
}

describe("readBastionState", () => {
  it("reads each facility's state, the turn, the purse and the next steps", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    const garden = character.addItem({
      name: "Garden",
      type: "facility",
      img: "garden.webp",
      system: {
        type: { value: "special", subtype: "garden" },
        progress: { value: 0, max: null, order: "" },
        craft: { item: null, quantity: 1 },
        disabled: false,
        size: "roomy",
      },
    });
    withOrders(garden, ["harvest", "change"]);
    await facility.update({
      system: { progress: { value: 3, max: 7, order: "craft" } },
    });
    await bastion.update({
      system: { currency: { pp: 0, gp: 140, ep: 0, sp: 0, cp: 0 } },
    });
    await bastion.setFlag(M, "turn", { index: 2, lastTurnAt: 0 });
    await bastion.setFlag(M, "turnRecord", {
      mode: "orders",
      eventRolled: false,
      idleTurns: 0,
    });

    // Act
    const summary = state(character, deps);

    // Assert
    expect(summary?.turn).toBe(3);
    expect(summary?.mode).toBe("orders");
    expect(summary?.purse.gp).toBe(140);
    expect(summary?.facilities).toEqual([
      {
        id: facility.id,
        name: "Smithy",
        special: true,
        status: "working",
        order: "craft",
        daysLeft: 4,
        orders: 1,
      },
      {
        id: garden.id,
        name: "Garden",
        special: true,
        status: "idle",
        order: "",
        daysLeft: 0,
        orders: 2,
      },
    ]);
    expect(summary?.steps).toEqual([
      { kind: "idle", facilityId: garden.id, name: "Garden" },
    ]);
    expect(summary?.counts).toMatchObject({ working: 1, idle: 1 });
  });

  it("names the entry a room waits on, and finished work held until paid", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await facility.update({
      system: { progress: { value: 0, max: 7, order: "craft" } },
    });
    await bastion.setFlag(
      M,
      "ledger.e1",
      createEntry({
        id: "e1",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 25,
        status: "awaiting",
        createdAt: 0,
      }),
    );

    // Act
    const summary = state(character, deps);

    // Assert
    expect(summary?.facilities[0]).toMatchObject({
      status: "awaiting",
      owed: { entryId: "e1", gp: 25, order: "craft" },
    });
    expect(summary?.steps[0]).toMatchObject({ kind: "pay", entryId: "e1" });
  });

  it("reads a locked room's entry from its held results", async () => {
    // Arrange
    const { character, facility, bastion, deps } = await setup();
    await bastion.setFlag(
      M,
      "ledger.e2",
      createEntry({
        id: "e2",
        facilityId: facility.id,
        source: "order",
        order: "craft",
        amountGp: 10,
        status: "locked",
        createdAt: 0,
      }),
    );
    await bastion.setFlag(M, `lockedResults.${facility.id}`, {
      items: [],
      ledgerId: "e2",
      completedAt: 0,
    });

    // Act
    const summary = state(character, deps);

    // Assert
    expect(summary?.facilities[0]).toMatchObject({
      status: "locked",
      owed: { entryId: "e2", gp: 10 },
    });
  });

  it("marks a room held for the GM", async () => {
    const { character, facility, bastion, deps } = await setup();
    await bastion.setFlag(M, `orderHolds.${facility.id}`, {
      reason: "unrecorded",
      costGp: 5,
      at: 0,
    });

    const summary = state(character, deps);

    expect(summary?.facilities[0]).toMatchObject({
      status: "awaiting",
      held: true,
    });
    expect(summary?.steps[0]).toMatchObject({ kind: "held" });
  });

  it("asks no order of a Vast facility whose only order is Enlarge", async () => {
    // Arrange
    const { character, facility, deps } = await setup();
    await facility.update({ "system.size": "vast" });
    withOrders(facility, ["enlarge"]);

    // Act
    const summary = state(character, deps);

    // Assert
    expect(summary?.facilities[0]).toMatchObject({
      status: "idle",
      orders: 0,
    });
    expect(summary?.steps).toEqual([{ kind: "choose" }]);
  });

  it("asks no order of the Agency or the Zone while the bastion travels", async () => {
    // Arrange: the Smithy works, a helm's Travel runs
    const { character, facility, deps } = await setup();
    await facility.update({
      system: { progress: { value: 3, max: 7, order: "craft" } },
    });
    bookRoom(character, "lyrandar-helm", ["empower"], {
      max: 7,
      order: "empower",
    });
    const agency = bookRoom(character, "inquisitive-agency", ["research"]);
    const zone = bookRoom(character, "manifest-zone", ["empower"]);
    await zone.setFlag(M, "plane", "fernia");

    // Act
    const summary = state(character, deps);

    // Assert
    const of = (id: string) => summary?.facilities.find((f) => f.id === id);
    expect(of(agency.id)).toMatchObject({ status: "idle", orders: 0 });
    expect(of(zone.id)).toMatchObject({ status: "idle", orders: 0 });
    expect(summary?.steps).toEqual([{ kind: "choose" }]);
  });

  it("asks an order of the Agency once the bastion has arrived", async () => {
    // Arrange
    const { character, deps } = await setup();
    bookRoom(character, "lyrandar-helm", ["empower"]);
    const agency = bookRoom(character, "inquisitive-agency", ["research"]);

    // Act
    const summary = state(character, deps);

    // Assert
    expect(summary?.steps).toContainEqual({
      kind: "idle",
      facilityId: agency.id,
      name: "inquisitive-agency",
    });
  });

  it("asks no order of a Zone with no plane, whose Empower waits for one", async () => {
    // Arrange
    const { character, deps } = await setup();
    const zone = bookRoom(character, "manifest-zone", ["empower"]);

    // Act
    const before = state(character, deps);
    await zone.setFlag(M, "plane", "fernia");
    const after = state(character, deps);

    // Assert
    expect(before?.steps).not.toContainEqual(
      expect.objectContaining({ kind: "idle", facilityId: zone.id }),
    );
    expect(after?.steps).toContainEqual(
      expect.objectContaining({ kind: "idle", facilityId: zone.id }),
    );
  });

  it("asks nothing of an owner away and out of touch", async () => {
    const { character, bastion, deps } = await setup();
    await bastion.setFlag(M, "presence", { away: true, canCommunicate: false });

    expect(state(character, deps)?.steps).toEqual([
      { kind: "absent", reason: "away" },
    ]);
  });

  it("has no summary while the bastion isn't set up", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    expect(
      readBastionState(character, {
        port: world.port,
        settings: () => DEFAULT_SETTINGS,
        gm: memoryGmState(),
      }),
    ).toBeUndefined();
  });
});
