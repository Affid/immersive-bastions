import { describe, expect, it, vi } from "vitest";
import { readTurnLog } from "../../src/domain/turn-log.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { turnLogHooks } from "../../src/foundry/turn-log-wiring.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

describe("the turn log's wiring", () => {
  it("records a turn through the GM's chunk and its own", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    const bastion = await ensureStorage(world, character);
    const gm = memoryGmState();
    const services = vi.fn<LoadServices>(() => Promise.resolve(gmServices));
    const hooks = turnLogHooks(
      {
        port: world.port,
        gmState: gm,
        messages: () => [],
        hooks: { on: () => 1 },
        onError: (error) => {
          throw error;
        },
        services,
      },
      createSerializer(),
    );

    // Act
    await hooks.start(character, 7);
    const during = gmServices.recording(character.uuid);
    await gm.update(bastion.id, { turn: 1 });
    await hooks.end(character);

    // Assert
    expect(during).toBe(true);
    expect(gmServices.recording(character.uuid)).toBe(false);
    const log = readTurnLog(bastion.getFlag("immersive-bastions", "turnLog"));
    expect(log["1"]?.days).toBe(7);
    expect(log["1"]?.undo?.fields).toEqual([
      { doc: "gm", path: "turn", before: 0, after: 1 },
    ]);
    expect(services).toHaveBeenCalledTimes(2);
  });

  it("records a day through the GM's chunk and its own", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "smithy", {
      progress: { value: 6, max: 7, order: "craft", paid: true },
    });
    const bastion = await ensureStorage(world, character);
    const hooks = turnLogHooks(
      {
        port: world.port,
        gmState: memoryGmState(),
        messages: () => [],
        hooks: { on: () => 1 },
        onError: (error) => {
          throw error;
        },
        services: () => Promise.resolve(gmServices),
      },
      createSerializer(),
    );

    // Act
    await hooks.start(character, 1, { deferred: false });
    await facility.update({
      system: { progress: { value: 0, max: null, order: "", paid: false } },
    });
    await hooks.end(character, true);

    // Assert
    expect(bastion.getFlag("immersive-bastions", "turnDays")).toEqual({
      completed: [{ facilityId: facility.id, name: "Smithy", order: "craft" }],
      delivered: [],
      gold: { in: 0, out: 0 },
    });
    expect(bastion.getFlag("immersive-bastions", "turnLog")).toBeUndefined();
  });
});
