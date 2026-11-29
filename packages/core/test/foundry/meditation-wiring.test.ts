import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import {
  inTurn,
  meditationBeforeAdvance,
} from "../../src/foundry/meditation-wiring.ts";
import { createSerializer } from "../../src/foundry/serial.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";

describe("meditationBeforeAdvance", () => {
  it("loads the GM's chunk only for a bastion with a meditation", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "meditationChamber");
    const bastion = await ensureStorage(world, character);
    const passMeditation = vi.fn(() => Promise.resolve());
    const services = vi.fn(() => Promise.resolve({ passMeditation }));
    const hook = meditationBeforeAdvance(
      {
        port: world.port,
        services: services as never,
        gmState: memoryGmState(),
        recipients: () => [],
      },
      createSerializer(),
    );

    // Act
    await hook(character, 7);
    await bastion.setFlag(M, "meditation", {
      facilityId: "f",
      days: 0,
      startedAt: 1,
    });
    await hook(character, 7);

    // Assert
    expect(services).toHaveBeenCalledTimes(1);
    expect(passMeditation).toHaveBeenCalledWith(
      character,
      bastion,
      7,
      expect.anything(),
    );
  });
});

describe("inTurn", () => {
  it("runs the hooks one after another", async () => {
    const seen: string[] = [];
    const a = vi.fn(async () => {
      await Promise.resolve();
      seen.push("a");
    });
    const b = vi.fn(() => {
      seen.push("b");
      return Promise.resolve();
    });
    await inTurn(a, b)({} as never, 3);
    expect(seen).toEqual(["a", "b"]);
  });
});
