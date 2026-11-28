import { describe, expect, it, vi } from "vitest";
import { gmServices } from "../../src/foundry/gm-services.ts";
import type { LoadServices } from "../../src/foundry/gm-services-load.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import {
  visitsAttacked,
  visitsBeforeAdvance,
  type VisitWatchDeps,
} from "../../src/foundry/visit-watch.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const CIRCLE = "circleRoom000001";

async function setup(options: { visits?: boolean; gm?: boolean } = {}) {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  character.addItem({
    _id: CIRCLE,
    name: "Circle",
    type: "facility",
    system: { type: { value: "special", subtype: "teleportationCircle" } },
  });
  const bastion = await ensureStorage(world, character);
  if (options.visits !== false)
    await bastion.setFlag(M, "visits", { [CIRCLE]: { daysLeft: 10 } });
  const deps: VisitWatchDeps = {
    port: world.port,
    services: vi.fn<LoadServices>(() => Promise.resolve(gmServices)),
    recipients: () => ["gm1", "player1"],
    isGM: () => options.gm ?? true,
    onError: vi.fn(),
  };
  return { world, character, bastion, deps };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("visitsBeforeAdvance", () => {
  it("takes an advance's days off the bastion's visits", async () => {
    // Arrange
    const { character, bastion, deps } = await setup();
    const before = visitsBeforeAdvance(deps, createSerializer());

    // Act
    await before(character, 7);

    // Assert
    expect(deps.services).toHaveBeenCalledTimes(1);
    expect(bastion.getFlag(M, "visits")).toEqual({ [CIRCLE]: { daysLeft: 3 } });
  });

  it("loads nothing for a bastion without visits, or without a bastion", async () => {
    // Arrange
    const { world, character, deps } = await setup({ visits: false });
    const before = visitsBeforeAdvance(deps, createSerializer());
    const { character: newcomer } = characterWithFacility(world);

    // Act
    await before(character, 7);
    await before(newcomer, 7);

    // Assert
    expect(deps.services).not.toHaveBeenCalled();
  });

  it("waits for the character's queue", async () => {
    // Arrange: a request for the character is still running
    const { character, bastion, deps } = await setup();
    const serial = createSerializer();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const busy = serial(character.uuid, () => gate);

    // Act
    const passing = visitsBeforeAdvance(deps, serial)(character, 7);
    await flush();
    const during: unknown = structuredClone(bastion.getFlag(M, "visits"));
    release();
    await Promise.all([busy, passing]);

    // Assert
    expect(during).toEqual({ [CIRCLE]: { daysLeft: 10 } });
    expect(bastion.getFlag(M, "visits")).toEqual({ [CIRCLE]: { daysLeft: 3 } });
  });
});

describe("visitsAttacked", () => {
  it("ends the bastion's visits with a card", async () => {
    // Arrange
    const { world, character, bastion, deps } = await setup();

    // Act
    await visitsAttacked(deps)(character, bastion);

    // Assert
    expect(bastion.getFlag(M, "visits")).toBeUndefined();
    expect(JSON.stringify(world.messages)).toContain(`${M}.circle.attacked`);
  });

  it("loads nothing for a bastion without visits", async () => {
    const { character, bastion, deps } = await setup({ visits: false });

    await visitsAttacked(deps)(character, bastion);

    expect(deps.services).not.toHaveBeenCalled();
  });

  it("loads nothing on a player's client", async () => {
    const { character, bastion, deps } = await setup({ gm: false });

    await visitsAttacked(deps)(character, bastion);

    expect(deps.services).not.toHaveBeenCalled();
    expect(bastion.getFlag(M, "visits")).toEqual({
      [CIRCLE]: { daysLeft: 10 },
    });
  });

  it("reports a failure without failing the attack", async () => {
    // Arrange: the GM's chunk can't load
    const { character, bastion, deps } = await setup();
    const error = new Error("offline");
    const failing = {
      ...deps,
      services: vi.fn<LoadServices>(() => Promise.reject(error)),
    };

    // Act
    await visitsAttacked(failing)(character, bastion);

    // Assert
    expect(deps.onError).toHaveBeenCalledWith(error);
  });
});
