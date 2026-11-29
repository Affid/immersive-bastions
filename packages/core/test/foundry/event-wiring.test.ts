import { describe, expect, it, vi } from "vitest";
import {
  choiceCloser,
  eventDeps,
  eventRoller,
} from "../../src/foundry/event-wiring.ts";
import type { GmServices } from "../../src/foundry/gm-services.ts";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { DEFAULT_SETTINGS } from "../../src/foundry/settings.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

async function setup() {
  const world = fakeWorld();
  const { character } = characterWithFacility(world);
  const bastion = await ensureStorage(world, character);
  const gmState = memoryGmState();
  await gmState.update(bastion.id, { turn: 6, walled: true });
  const services = {
    rollEvent: vi.fn(() => Promise.resolve("treasure")),
    closeChoices: vi.fn(() => Promise.resolve()),
  };
  const env = {
    port: world.port,
    gmState,
    services: () => Promise.resolve(services as unknown as GmServices),
    recipients: () => [],
    isGM: () => true,
    onError: vi.fn(),
  };
  return { world, character, bastion, env, services };
}

const settings = () => DEFAULT_SETTINGS;

describe("eventDeps", () => {
  it("reads the GM's turn count and walls for the bastion", async () => {
    // Arrange
    const { bastion, env } = await setup();

    // Act
    const deps = eventDeps(env, settings);

    // Assert
    expect(deps.turnOf(bastion)).toBe(6);
    expect(deps.walled?.(bastion)).toBe(true);
  });
});

describe("eventRoller", () => {
  it("rolls through the GM's services", async () => {
    // Arrange
    const { character, env, services } = await setup();

    // Act
    const kind = await eventRoller(env, settings)(character);

    // Assert
    expect(kind).toBe("treasure");
    expect(services.rollEvent).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
  });
});

describe("choiceCloser", () => {
  it("closes the character's choices in its queue", async () => {
    // Arrange
    const { character, env, services } = await setup();
    const queue = createSerializer();
    let release = (): void => undefined;
    const busy = queue(
      character.uuid,
      () => new Promise<void>((resolve) => (release = resolve)),
    );

    // Act
    const closing = choiceCloser(env, settings, queue)(character);
    await Promise.resolve();

    // Assert: it waits for the task ahead of it
    expect(services.closeChoices).not.toHaveBeenCalled();
    release();
    await busy;
    await closing;
    expect(services.closeChoices).toHaveBeenCalledWith(
      character,
      expect.objectContaining({ port: env.port }),
    );
  });
});
