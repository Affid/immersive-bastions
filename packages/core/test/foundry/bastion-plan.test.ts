import { describe, expect, it } from "vitest";
import { planPart } from "../../src/foundry/bastion-plan.ts";
import type { RoomsDeps } from "../../src/foundry/bastion-rooms.ts";
import {
  characterWithFacility,
  ensureStorage,
  FakeActor,
  fakeWorld,
  type FakeWorld,
} from "../fakes.ts";

const M = "immersive-bastions";

const l = (key: string): string => key;

const deps = (world: FakeWorld): RoomsDeps =>
  ({ port: world.port, canManage: () => true }) as unknown as RoomsDeps;

describe("the Plan tab (docs/PLAN.md 13, item 354)", () => {
  it("says a character with no facilities has nothing to plan yet", () => {
    const world = fakeWorld();
    const character = new FakeActor({ name: "Newcomer", type: "character" });

    const html = planPart.html(character, deps(world), l);

    expect(html).toContain(`${M}.bastion.noFacilities`);
  });

  it("says, as the other tabs do, a bastion that isn't set up yet", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    const html = planPart.html(character, deps(world), l);

    expect(html).toContain(`${M}.bastion.notReady`);
  });

  it("says so when none of the facilities takes orders, rather than staying empty", async () => {
    // Arrange: a basic facility, which takes no orders
    const world = fakeWorld();
    const { character } = characterWithFacility(world, "bedroom", {
      type: { value: "basic", subtype: "bedroom" },
    });
    await ensureStorage(world, character);

    // Act
    const html = planPart.html(character, deps(world), l);

    // Assert
    expect(html).toContain(`${M}.plan.noOrders`);
  });
});
