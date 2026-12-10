import { describe, expect, it } from "vitest";
import { tipWindowTitles } from "../../src/foundry/window-title-tip.ts";

type Render = (...args: never[]) => unknown;

function hooks() {
  const handlers = new Map<string, Render>();
  return {
    bus: {
      on: (hook: string, fn: Render) => {
        handlers.set(hook, fn);
        return 1;
      },
    },
    render: (app: unknown) => {
      (handlers.get("renderApplicationV2") as (app: unknown) => void)(app);
    },
  };
}

function app(classes: readonly string[], title: string) {
  const attrs: Record<string, string> = {};
  return {
    attrs,
    title,
    options: { classes },
    window: {
      title: {
        setAttribute: (name: string, value: string) => {
          attrs[name] = value;
        },
      },
    },
  };
}

describe("tipWindowTitles", () => {
  it("gives a module window's title its whole text as a tooltip, as text", () => {
    // Arrange: a name is player text, which Foundry draws as HTML in
    // `data-tooltip` but as text in `data-tooltip-text`
    const { bus, render } = hooks();
    const bastion = app(
      ["immersive-bastions-window", "dnd5e2"],
      "Bastion: Seraphina <img src=x>",
    );
    tipWindowTitles(bus);

    // Act
    render(bastion);

    // Assert
    expect(bastion.attrs).toEqual({
      "data-tooltip-text": "Bastion: Seraphina <img src=x>",
    });
  });

  it("leaves other windows, and windows without a frame, alone", () => {
    // Arrange
    const { bus, render } = hooks();
    const sheet = app(["dnd5e2", "sheet"], "Hero");
    tipWindowTitles(bus);

    // Act and assert
    render(sheet);
    render({ title: "x", options: { classes: ["immersive-bastions-window"] } });
    render({});
    expect(sheet.attrs).toEqual({});
  });
});
