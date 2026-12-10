import { afterEach, describe, expect, it, vi } from "vitest";
import { liveTicks } from "../../src/foundry/live-ticks.ts";

interface WaitOptions {
  readonly buttons: readonly {
    callback(event: unknown, button: unknown): unknown;
  }[];
}

function stubDialog(answer: (options: WaitOptions) => unknown) {
  vi.stubGlobal("foundry", {
    applications: {
      api: {
        DialogV2: {
          wait: (options: WaitOptions) => Promise.resolve(answer(options)),
        },
      },
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("liveTicks", () => {
  it("returns the values of the ticked boxes when OK is pressed", async () => {
    // Arrange
    const form = {
      querySelectorAll: () => [{ value: "a" }, { value: "merc" }],
    };
    stubDialog((options) => options.buttons[0]?.callback({}, { form }));

    // Act / Assert
    expect(await liveTicks("Title", "<p>x</p>", "Send")).toEqual(["a", "merc"]);
  });

  it("makes the dialog 480 px wide", async () => {
    // Arrange
    const seen: object[] = [];
    stubDialog((options) => {
      seen.push(options);
      return null;
    });

    // Act
    await liveTicks("Title", "", "Send");

    // Assert
    expect(seen[0]).toMatchObject({ position: { width: 480 } });
  });

  it("returns null when the dialog is closed, or there is none", async () => {
    stubDialog(() => null);
    expect(await liveTicks("Title", "", "Send")).toBeNull();

    vi.unstubAllGlobals();
    expect(await liveTicks("Title", "", "Send")).toBeNull();
  });
});
