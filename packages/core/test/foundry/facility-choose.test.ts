import { describe, expect, it, vi } from "vitest";
import { chooseFacility } from "../../src/foundry/facility-choose.ts";
import { characterWithFacility, fakeWorld } from "../fakes.ts";

const event = { type: "click" } as unknown as Event;

function withSheet(actions: Record<string, unknown>) {
  const { character } = characterWithFacility(fakeWorld());
  const sheet = { options: { actions } };
  Object.assign(character, { sheet });
  return { character, sheet };
}

describe("chooseFacility", () => {
  it("runs dnd5e's own picker from the character's sheet, for the kind asked", () => {
    // Arrange
    const findItem = vi.fn(() => Promise.resolve());
    const { character, sheet } = withSheet({ findItem });

    // Act
    chooseFacility(character, "special", event, vi.fn());

    // Assert
    expect(findItem).toHaveBeenCalledWith(event, {
      dataset: { itemType: "facility", facilityType: "special" },
    });
    expect(findItem.mock.contexts[0]).toBe(sheet);
  });

  it("runs an action given as a handler", () => {
    const handler = vi.fn(() => Promise.resolve());
    const { character } = withSheet({ findItem: { handler } });

    chooseFacility(character, "basic", event, vi.fn());

    expect(handler).toHaveBeenCalledWith(event, {
      dataset: { itemType: "facility", facilityType: "basic" },
    });
  });

  it("reports a picker that fails", async () => {
    const onError = vi.fn();
    const { character } = withSheet({
      findItem: () => Promise.reject(new Error("closed")),
    });

    chooseFacility(character, "basic", event, onError);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("does nothing without dnd5e's action", () => {
    const onError = vi.fn();
    const { character } = withSheet({});

    expect(() => {
      chooseFacility(character, "special", event, onError);
    }).not.toThrow();
    expect(onError).not.toHaveBeenCalled();
  });
});
