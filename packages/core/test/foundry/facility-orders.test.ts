import { describe, expect, it } from "vitest";
import { orderActivities } from "../../src/foundry/facility-orders.ts";
import type { FacilityItem } from "../../src/foundry/types.ts";

/** A facility with dnd5e's order activities, at a size and state. */
function facility(
  size: string,
  orders: readonly string[],
  more: Readonly<Record<string, unknown>> = {},
): FacilityItem {
  const list = orders.map((order, i) => ({
    id: `a${String(i)}`,
    type: "order",
    order,
  }));
  return {
    system: { size, activities: { values: () => list.values() }, ...more },
  } as unknown as FacilityItem;
}

describe("orderActivities", () => {
  it("lists every order the facility offers, Enlarge included while it can grow", () => {
    // Act
    const orders = orderActivities(facility("roomy", ["research", "enlarge"]));

    // Assert
    expect(orders).toEqual([
      { activityId: "a0", order: "research" },
      { activityId: "a1", order: "enlarge" },
    ]);
  });

  it("leaves out Enlarge once the facility is Vast, as dnd5e refuses it", () => {
    // Act
    const orders = orderActivities(facility("vast", ["research", "enlarge"]));

    // Assert
    expect(orders).toEqual([{ activityId: "a0", order: "research" }]);
  });

  it("keeps a Vast facility's other orders while one runs or it is shut down", () => {
    // Arrange
    const busy = facility("vast", ["craft", "enlarge"], {
      progress: { value: 2, max: 7, order: "craft" },
      disabled: true,
    });

    // Act
    const orders = orderActivities(busy);

    // Assert
    expect(orders).toEqual([{ activityId: "a0", order: "craft" }]);
  });

  it("is empty without activities", () => {
    expect(
      orderActivities({ system: { size: "vast" } } as unknown as FacilityItem),
    ).toEqual([]);
  });
});
