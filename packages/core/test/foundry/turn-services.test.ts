import { describe, expect, it, vi } from "vitest";
import { readTurnLog } from "../../src/domain/turn-log.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { turnLogHooks } from "../../src/foundry/turn-log-wiring.ts";
import { recordFor } from "../../src/domain/order-record.ts";
import { recordOf } from "../../src/foundry/order-records.ts";
import { deletion } from "../../src/foundry/deletion.ts";
import { turnServices } from "../../src/foundry/turn-services.ts";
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

const M = "immersive-bastions";

/** A hero whose Smithy's open craft is recorded, at world time 7000. */
async function openCraft() {
  const world = fakeWorld();
  const { character, facility } = characterWithFacility(world, "smithy", {
    progress: { value: 0, max: 10, order: "craft", paid: true },
  });
  world.documents.set(character.uuid, character);
  const bastion = await ensureStorage(world, character);
  await bastion.setFlag(M, `orderRecords.${facility.id}`, {
    ...recordFor(
      {
        order: "craft",
        days: 10,
        craftItem: null,
        quantity: 1,
        buildingSize: null,
        size: "roomy",
        special: true,
        trade: null,
      },
      { entryId: null, costGp: 0, recruit: null, issuedAt: 1, by: "u1" },
    ),
  });
  world.time = 7000;
  return { world, character, facility, bastion };
}

const handover = (
  world: ReturnType<typeof fakeWorld>,
  serial = createSerializer(),
) => ({
  port: world.port,
  gm: memoryGmState(),
  messages: () => [],
  hooks: { on: () => 1 },
  serial,
  onError: vi.fn(),
});

describe("turnServices.startTurnLog and orders (PLAN-PLAY-FIXES.md 6)", () => {
  it("locks the open orders first, so an undo keeps them locked", async () => {
    // Arrange
    const { world, character, facility, bastion } = await openCraft();
    const env = handover(world);

    // Act
    await turnServices.startTurnLog(character, 7, env);

    // Assert
    expect(recordOf(bastion, facility.id)?.lockedAt).toBe(7000);
    expect(env.onError).not.toHaveBeenCalled();
  });

  it("locks in the character's queue, after a cancel already in it", async () => {
    // Arrange: a cancel holding the character's place, about to delete
    // the record
    const { world, character, facility, bastion } = await openCraft();
    const env = handover(world);
    let release = (): void => undefined;
    const cancel = env.serial(character.uuid, async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await bastion.update({
        [`flags.${M}.orderRecords.${facility.id}`]: deletion(),
      });
    });

    // Act
    const start = turnServices.startTurnLog(character, 7, env);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const meanwhile = recordOf(bastion, facility.id)?.lockedAt;
    release();
    await cancel;
    await start;

    // Assert: not locked before the cancel, and no record brought back
    expect(meanwhile).toBeUndefined();
    const records = bastion.getFlag(M, "orderRecords") as
      Record<string, unknown> | undefined;
    expect(records?.[facility.id]).toBeUndefined();
    expect(env.onError).not.toHaveBeenCalled();
  });
});
