import { describe, expect, it, vi } from "vitest";
import { askWith, stopHtml } from "../../src/foundry/run-ask.ts";

const T = "immersive-bastions.run";

/** Shows each key with its data, so the tests see what was asked for. */
const l = (key: string, data?: Readonly<Record<string, string>>): string =>
  data
    ? `${key}[${Object.entries(data)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")}]`
    : key;

describe("stopHtml", () => {
  it("explains what stopped the run", () => {
    const html = stopHtml(
      {
        reason: "unaffordable",
        week: 3,
        character: "Aria",
        room: "Smithy",
        label: "Craft: <x>",
        costGp: 50,
        choices: [],
      },
      l,
    );

    expect(html).toContain(
      `${T}.stop.unaffordable[week=3,name=Aria,room=Smithy,label=Craft: &lt;x&gt;,gold=50]`,
    );
  });
});

describe("askWith", () => {
  it("offers the stop's choices and returns the one picked", async () => {
    // Arrange
    const choose = vi.fn(() => Promise.resolve("skip"));
    const ask = askWith(choose, (k) => k);

    // Act
    const choice = await ask({
      reason: "refused",
      week: 1,
      character: "Aria",
      room: "Smithy",
      label: "Craft",
      costGp: 0,
      choices: ["retry", "skip", "stop"],
    });

    // Assert
    expect(choice).toBe("skip");
    expect(choose).toHaveBeenCalledWith(
      "immersive-bastions.run.stop.title",
      expect.stringContaining("run.stop.refused"),
      [
        { action: "retry", label: "immersive-bastions.run.choice.retry" },
        { action: "skip", label: "immersive-bastions.run.choice.skip" },
        { action: "stop", label: "immersive-bastions.run.choice.stop" },
      ],
    );
  });

  it("stops the run when the dialog is closed", async () => {
    const ask = askWith(
      () => Promise.resolve(null),
      (k) => k,
    );

    const choice = await ask({
      reason: "refused",
      week: 1,
      character: "",
      room: "",
      label: "",
      costGp: 0,
      choices: ["retry", "stop"],
    });

    expect(choice).toBe("stop");
  });
});
