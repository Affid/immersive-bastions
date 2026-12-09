import { describe, expect, it, vi } from "vitest";
import { memoryGmState } from "../../src/foundry/gm-state.ts";
import { outcomeDone } from "../../src/foundry/outcome-done.ts";
import { outcomeHooks } from "../../src/foundry/outcome-wiring.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

describe("outcomeHooks", () => {
  it("loads the GM's chunk, then hands it the outcome with the turn count", async () => {
    // Arrange
    const world = fakeWorld();
    const gmState = { get: () => ({ turn: 6 }) } as never;
    const run = vi.fn(() => Promise.resolve());
    const services = vi.fn(() => Promise.resolve({ outcomeDone: run }));
    const hooks = outcomeHooks({
      port: world.port,
      services: services as never,
      gmState,
      recipients: () => ["gm1"],
      settings: { register: vi.fn(), get: vi.fn() },
    });
    const { facility } = characterWithFacility(world, "library");
    const bastion = { id: "b1" };

    // Act
    await hooks.readyForOutcome?.(facility as unknown as FacilityItem);
    await hooks.onOutcome?.(facility as unknown as FacilityItem, "research");

    // Assert
    expect(services).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenCalledWith(facility, "research", expect.anything());
    await hooks.onOutcome?.(facility as unknown as FacilityItem, "maintain");
    expect(run).toHaveBeenCalledTimes(1);
    const deps = (run.mock.calls[0] as unknown[])[2] as {
      turnOf: (b: unknown) => number;
      gm: unknown;
    };
    expect(deps.turnOf(bastion)).toBe(6);
    expect(deps.gm).toBe(gmState);
  });
});

describe("outcomeDone", () => {
  it("sends the winnings kind to the Gaming Hall's winnings", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "gamingHall");
    await ensureStorage(world, character);
    const deps = {
      port: world.port,
      recipients: () => ["gm1"],
      journals: { get: () => undefined, create: vi.fn() },
      turnOf: () => 1,
      drawImplement: () => Promise.resolve(undefined),
      gm: memoryGmState(),
    };

    // Act
    await outcomeDone(facility as unknown as FacilityItem, "winnings", deps);

    // Assert
    expect(world.messages).toHaveLength(1);
    expect(JSON.stringify(world.messages[0])).toContain("card.winnings");
  });
});

describe("outcomeDone, the Heroes of Faerûn rooms", () => {
  it("sends the Den's and the Station's kinds to the book rooms' outcomes", async () => {
    // Arrange
    const world = fakeWorld();
    const { character, facility } = characterWithFacility(world, "", {
      identifier: "zhentarim-travel-station",
    });
    await ensureStorage(world, character);
    Object.assign(character, {
      effects: [],
      createEmbeddedDocuments: vi.fn(() => Promise.resolve([])),
      deleteEmbeddedDocuments: vi.fn(() => Promise.resolve([])),
    });
    const deps = {
      port: world.port,
      recipients: () => ["gm1"],
      journals: { get: () => undefined, create: vi.fn() },
      turnOf: () => 1,
      drawImplement: () => Promise.resolve(undefined),
      gm: memoryGmState(),
    };
    const real = facility as unknown as FacilityItem;

    // Act
    await outcomeDone(real, "reconnaissance", deps);
    await outcomeDone(real, "den", deps);

    // Assert
    const cards = JSON.stringify(world.messages);
    expect(cards).toContain("faerun.card.recon");
    expect(cards).toContain("faerun.card.denDone");
  });
});
