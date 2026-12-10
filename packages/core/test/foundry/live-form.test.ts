import { afterEach, describe, expect, it, vi } from "vitest";
import { liveForm } from "../../src/foundry/live-form.ts";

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

describe("liveForm", () => {
  it("returns the named fields, with only the radio button picked", async () => {
    // Arrange
    const inputs = [
      { name: "kind", value: "lore", type: "radio", checked: false },
      { name: "kind", value: "trinket", type: "radio", checked: true },
      { name: "topic", value: "Vecna", type: "text" },
      { name: "", value: "stray", type: "text" },
    ];
    const form = { querySelectorAll: () => inputs };
    stubDialog((options) => options.buttons[0]?.callback({}, { form }));

    // Act
    const values = await liveForm("Title", "<p>x</p>", "OK");

    // Assert
    expect(values).toEqual({ kind: "trinket", topic: "Vecna" });
  });

  it("makes the dialog 480 px wide unless asked for another width", async () => {
    // Arrange
    const seen: object[] = [];
    stubDialog((options) => {
      seen.push(options);
      return null;
    });

    // Act
    await liveForm("Title", "", "OK", 360);
    await liveForm("Title", "", "OK");

    // Assert
    expect(seen[0]).toMatchObject({ position: { width: 360 } });
    expect(seen[1]).toMatchObject({ position: { width: 480 } });
  });

  it("returns null when the dialog is closed, or there is none", async () => {
    stubDialog(() => null);
    expect(await liveForm("Title", "", "OK")).toBeNull();

    vi.unstubAllGlobals();
    expect(await liveForm("Title", "", "OK")).toBeNull();
  });
});
