import { describe, expect, it } from "vitest";
import { facilityPresetState } from "../../src/foundry/rooms.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

describe("facilityPresetState", () => {
  it("names a running order", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "smithy", {
      progress: { value: 1, max: 7, order: "craft", paid: true },
    });

    expect(
      facilityPresetState(facility as unknown as FacilityItem, world.port),
    ).toBe("working:craft");
  });

  it("is unstaffed when idle with empty hireling slots", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "smithy", {
      hirelings: { value: [], max: 2 },
    });

    expect(
      facilityPresetState(facility as unknown as FacilityItem, world.port),
    ).toBe("unstaffed");
  });

  it("is idle for a basic facility, whatever its slots say", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "bedroom", {
      type: { value: "basic", subtype: "bedroom" },
      hirelings: { value: [], max: 2 },
    });

    expect(
      facilityPresetState(facility as unknown as FacilityItem, world.port),
    ).toBe("idle");
  });

  it("tells a room being built", () => {
    const world = fakeWorld();
    const { facility } = characterWithFacility(world, "bedroom", {
      type: { value: "basic", subtype: "bedroom" },
      building: { built: false },
      progress: { value: 2, max: 14, order: "build", paid: true },
    });

    expect(
      facilityPresetState(facility as unknown as FacilityItem, world.port),
    ).toBe("building");
  });
});
