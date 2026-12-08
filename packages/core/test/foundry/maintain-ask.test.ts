import { describe, expect, it, vi } from "vitest";
import { maintainConfirmed } from "../../src/foundry/maintain-ask.ts";

const l = (key: string): string => key;

describe("maintainConfirmed", () => {
  it("asks first when Maintain can't be taken back, and stops on no", async () => {
    // Arrange
    const confirm = vi.fn(() => Promise.resolve(false));

    // Act
    const go = await maintainConfirmed(false, l, confirm);

    // Assert
    expect(go).toBe(false);
    expect(confirm).toHaveBeenCalledWith(
      "immersive-bastions.turns.maintain.ask",
      "immersive-bastions.turns.maintain.asked",
    );
  });

  it("goes on once the owner agrees", async () => {
    expect(await maintainConfirmed(false, l, () => Promise.resolve(true))).toBe(
      true,
    );
  });

  it("asks nothing while owners may change orders", async () => {
    const confirm = vi.fn(() => Promise.resolve(false));

    expect(await maintainConfirmed(true, l, confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
});
