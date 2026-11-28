import { describe, expect, it } from "vitest";
import { roomVisits } from "../../src/foundry/room-visits.ts";
import { characterWithFacility, ensureStorage, fakeWorld } from "../fakes.ts";

const M = "immersive-bastions";
const CIRCLE = "circleRoom000001";

describe("roomVisits", () => {
  it("names each visit's room with its days left; gone rooms are left out", async () => {
    // Arrange
    const world = fakeWorld();
    const { character } = characterWithFacility(world);
    character.addItem({ _id: CIRCLE, name: "Circle", type: "facility" });
    character.addItem({ _id: "notAFacility0001", name: "Rope", type: "loot" });
    const bastion = await ensureStorage(world, character);
    await bastion.setFlag(M, "visits", {
      [CIRCLE]: { daysLeft: 7 },
      goneRoom00000001: { daysLeft: 3 },
      notAFacility0001: { daysLeft: 3 },
    });

    // Act
    const visits = roomVisits(character, bastion);

    // Assert
    expect(visits).toEqual([{ id: CIRCLE, room: "Circle", daysLeft: 7 }]);
  });

  it("finds none without a bastion", () => {
    const world = fakeWorld();
    const { character } = characterWithFacility(world);

    expect(roomVisits(character, undefined)).toEqual([]);
  });
});
